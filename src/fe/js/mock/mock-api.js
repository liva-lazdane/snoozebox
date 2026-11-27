// Fake API: behaves like the real backend, but everything happens in the browser.
// "Database" = localStorage, so created NapPasses, accounts and payments survive a page reload.
import { ApiError } from '../errors.js';
import {
  locations, pricing, discounts, demoUsers, demoNapPasses, demoSessions, MOCK_SMS_CODE,
} from './mock-data.js';
import { calculatePrice } from '../pricing.js';
import { storage } from '../utils.js';

/** Wait a bit so the page behaves like a real network call (shows loading states). */
const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISIC_RE = /^[A-Z]\d{12}[A-Z]$/;           // BR-17: letter + 12 digits + letter
const MIN_PASSWORD = 8;
// No 0/O/1/I so the code is easy to read and type
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length) {
  let code = '';
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}

// ============================================================================
// Mock "tables"
// ============================================================================

/** All accounts: demo accounts (+ changes made in this browser) and new sign-ups */
function users() {
  const patches = storage.get('mock.userPatches') || {};
  const demo = demoUsers.map((u) => ({ ...u, ...patches[u.id] }));
  return [...demo, ...(storage.get('mock.users') || [])];
}

function saveUser(user) {
  if (demoUsers.some((u) => u.id === user.id)) {
    const patches = storage.get('mock.userPatches') || {};
    patches[user.id] = { isic: user.isic, password: user.password };
    storage.set('mock.userPatches', patches);
  } else {
    const list = storage.get('mock.users') || [];
    const i = list.findIndex((u) => u.id === user.id);
    if (i >= 0) list[i] = user; else list.push(user);
    storage.set('mock.users', list);
  }
}

/** All NapPasses: demo ones + ones created in this browser (stored by phone) */
function napPasses() {
  return [...demoNapPasses, ...Object.values(storage.get('mock.napPasses') || {})];
}

function saveNapPass(napPass) {
  const created = storage.get('mock.napPasses') || {};
  created[napPass.phone] = napPass;
  storage.set('mock.napPasses', created);
}

function findNapPass(code) {
  return napPasses().find((np) => np.code === code) || null;
}

/** BR-17: a NapPass gets student discounts if its account has an ISIC number */
function isStudentNapPass(napPass) {
  const owner = users().find((u) => u.id === napPass?.userId);
  return Boolean(owner?.isic);
}

/** Demo sessions + what was paid in this browser */
function allSessions() {
  const payments = storage.get('mock.payments') || {};
  return demoSessions().map((s) => (payments[s.id] ? { ...s, ...payments[s.id] } : s));
}

/** What the API sends about a user (never the password!) */
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, isStudent: Boolean(u.isic) });

// ---- "Cookie": who is signed in --------------------------------------------
function currentUser() {
  const id = storage.get('mock.signedInUserId');
  return users().find((u) => u.id === id) || null;
}
function requireUser() {
  const user = currentUser();
  if (!user) throw new ApiError('not_signed_in', 401);
  return user;
}

// ============================================================================
// Locations & prices
// ============================================================================

export async function getLocations() {
  await delay();
  return locations.map((loc) => ({
    id: loc.id,
    name: loc.name,
    city: loc.city,
    podsTotal: loc.pods.length,
    podsFree: loc.pods.filter((state) => state === 'free').length,
  }));
}

export async function getPricing() {
  await delay(150);
  return structuredClone(pricing);
}

// ============================================================================
// Phone verification (FR-01, FR-05, BR-16)
// ============================================================================

const pendingCodes = new Map(); // phone → { attempts, expiresAt, verified }

export async function requestPhoneCode(phone) {
  await delay();
  if (!PHONE_RE.test(phone)) throw new ApiError('phone_invalid', 400);
  pendingCodes.set(phone, { attempts: 0, expiresAt: Date.now() + 10 * 60 * 1000 });
  console.info(`[mock SMS] Code for ${phone}: ${MOCK_SMS_CODE}`);
  return { sent: true, demoCode: MOCK_SMS_CODE };
}

function checkPhoneCode(phone, code) {
  const pending = pendingCodes.get(phone);
  if (!pending || Date.now() > pending.expiresAt) throw new ApiError('code_expired', 400);
  if (pending.attempts >= 5) throw new ApiError('too_many_attempts', 429);
  if (code !== MOCK_SMS_CODE) {
    pending.attempts++;
    throw new ApiError('code_invalid', 400);
  }
  pendingCodes.delete(phone);
}

/** Guest NapPass: check the SMS code and get the NapPass for this phone (new or existing). */
export async function verifyPhoneCode(phone, code) {
  await delay();
  checkPhoneCode(phone, code);
  const existing = napPasses().find((np) => np.phone === phone);   // one NapPass per phone
  if (existing) return { napPass: { code: existing.code, phone }, existing: true };
  const napPass = { code: `NP-${randomCode(6)}`, phone, userId: null, createdAt: new Date().toISOString() };
  saveNapPass(napPass);
  return { napPass, existing: false };
}

// ============================================================================
// Accounts (FR-05 to FR-07, FR-10 to FR-14)
// ============================================================================

export async function getMe() {
  await delay(80);
  const user = currentUser();
  return user ? publicUser(user) : null;
}

export async function signIn(email, password) {
  await delay();
  const user = users().find((u) => u.email === String(email).trim().toLowerCase());
  // Same error for "no such e-mail" and "wrong password" – do not tell attackers which e-mails exist
  if (!user || user.password !== password) throw new ApiError('invalid_credentials', 401);
  storage.set('mock.signedInUserId', user.id);
  return publicUser(user);
}

export async function signOut() {
  await delay(100);
  storage.set('mock.signedInUserId', null);
  return { ok: true };
}

export async function signUp({ name, email, password, phone, code }) {
  await delay();
  email = String(email ?? '').trim().toLowerCase();
  if (!String(name ?? '').trim()) throw new ApiError('name_required', 400);
  if (!EMAIL_RE.test(email)) throw new ApiError('email_invalid', 400);
  if (String(password ?? '').length < MIN_PASSWORD) throw new ApiError('password_too_short', 400);
  if (!PHONE_RE.test(phone ?? '')) throw new ApiError('phone_invalid', 400);
  if (users().some((u) => u.email === email)) throw new ApiError('email_taken', 409);
  const napPass = napPasses().find((np) => np.phone === phone);
  if (napPass?.userId) throw new ApiError('phone_taken', 409);         // BR-16: one account per phone
  checkPhoneCode(phone, code);

  const user = { id: Date.now(), name: name.trim(), email, password, role: 'napper', isic: null };
  saveUser(user);
  // FR-05: a guest NapPass on this phone moves into the account; otherwise create a new one
  if (napPass) {
    saveNapPass({ ...napPass, userId: user.id });
  } else {
    saveNapPass({ code: `NP-${randomCode(6)}`, phone, userId: user.id, createdAt: new Date().toISOString() });
  }
  storage.set('mock.signedInUserId', user.id);
  return { user: publicUser(user), napPassMoved: Boolean(napPass) };
}

export async function requestPasswordReset(email) {
  await delay();
  const user = users().find((u) => u.email === String(email).trim().toLowerCase());
  let demoLink = null;
  if (user) {
    const token = randomCode(24);
    const tokens = storage.get('mock.resetTokens') || {};
    tokens[token] = { userId: user.id, expiresAt: Date.now() + 60 * 60 * 1000 };   // 1 hour
    storage.set('mock.resetTokens', tokens);
    demoLink = `reset_password.html?token=${token}`;
    console.info(`[mock e-mail] Password reset link for ${user.email}: ${demoLink}`);
  }
  // Always the same answer, so nobody can find out which e-mails have an account
  return { sent: true, demoLink };
}

export async function resetPassword(token, password) {
  await delay();
  const tokens = storage.get('mock.resetTokens') || {};
  const entry = tokens[token];
  if (!entry || entry.expiresAt < Date.now()) throw new ApiError('token_invalid', 400);
  if (String(password ?? '').length < MIN_PASSWORD) throw new ApiError('password_too_short', 400);
  const user = users().find((u) => u.id === entry.userId);
  saveUser({ ...user, password });
  delete tokens[token];                          // a link works only once
  storage.set('mock.resetTokens', tokens);
  return { ok: true };
}

/** Everything for account.html: user, NapPass, discounts, history */
export async function getMyAccount() {
  await delay();
  const user = requireUser();
  const napPass = napPasses().find((np) => np.userId === user.id) || null;
  const sessions = napPass
    ? allSessions().filter((s) => s.napPassCode === napPass.code)
        .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
        .map((s) => present(s))
    : [];
  const used = (storage.get('mock.usedOnce') || {})[napPass?.code] || [];
  const myDiscounts = discounts
    .filter((d) => d.active && (!d.validUntil || new Date(`${d.validUntil}T23:59:59+01:00`) > new Date()))
    .filter((d) => d.audience === 'public'
      || (d.audience === 'students' && user.isic)
      || (d.audience === 'assigned' && d.assignedTo?.includes(user.id)))
    .map((d) => ({ code: d.code, type: d.type, value: d.value, audience: d.audience, used: d.oncePerNapPass && used.includes(d.code) }));

  return {
    user: { ...publicUser(user), isic: user.isic },
    napPass: napPass && {
      code: napPass.code,
      phone: napPass.phone,
      blocked: sessions.some((s) => s.status === 'unpaid'),
    },
    discounts: myDiscounts,
    sessions,
  };
}

/** FR-14: add an ISIC number → student status (BR-17) */
export async function setIsic(rawNumber) {
  await delay();
  const user = requireUser();
  const isic = String(rawNumber ?? '').replace(/\s/g, '').toUpperCase();
  if (!ISIC_RE.test(isic)) throw new ApiError('isic_invalid', 400);
  if (users().some((u) => u.isic === isic && u.id !== user.id)) throw new ApiError('isic_taken', 409);
  saveUser({ ...user, isic });
  return { isic, isStudent: true };
}

export async function removeIsic() {
  await delay();
  const user = requireUser();
  saveUser({ ...user, isic: null });
  return { isStudent: false };
}

// ============================================================================
// Stays & payment (FR-02, FR-03, UC-03)
// ============================================================================

function findDiscount(code) {
  return discounts.find((x) => x.code === String(code).trim().toUpperCase()) || null;
}

/** Check a discount code for this NapPass (BR-09, BR-10, BR-17). Returns the discount or throws. */
function checkDiscount(code, napPass) {
  if (!code) return null;
  const d = findDiscount(code);
  if (!d || !d.active) throw new ApiError('discount_not_found', 400);
  if (d.validUntil && new Date(`${d.validUntil}T23:59:59+01:00`) < new Date()) throw new ApiError('discount_expired', 400);
  if (d.audience === 'students' && !isStudentNapPass(napPass)) throw new ApiError('discount_students_only', 400);
  if (d.audience === 'assigned' && !d.assignedTo?.includes(napPass.userId)) throw new ApiError('discount_not_assigned', 400);
  const used = storage.get('mock.usedOnce') || {};
  if (d.oncePerNapPass && used[napPass.code]?.includes(d.code)) throw new ApiError('discount_already_used', 400);
  return d;
}

/** Session as the API sends it: with the price (running price if still inside). */
function present(session, discount = null) {
  const end = session.endedAt ?? new Date();
  let price = session.price;
  if (!price) {
    const used = discount ?? (session.discountCode ? findDiscount(session.discountCode) : null);
    price = calculatePrice({ start: session.startedAt, end, pricing, discount: used });
  }
  return {
    id: session.id,
    location: session.location,
    pod: session.pod,
    startedAt: new Date(session.startedAt).toISOString(),
    endedAt: session.endedAt ? new Date(session.endedAt).toISOString() : null,
    status: session.status,
    paidAt: session.paidAt ? new Date(session.paidAt).toISOString() : null,
    discountCode: discount?.code ?? session.discountCode ?? null,
    price,
  };
}

/**
 * Look up a NapPass and its most important stay:
 * unpaid first (must be paid), then a stay that is still running, then the last paid one.
 */
export async function lookupNapPass(rawCode) {
  await delay();
  const code = String(rawCode).trim().toUpperCase();
  const napPass = findNapPass(code);
  if (!napPass) throw new ApiError('nappass_not_found', 404);

  const sessions = allSessions().filter((s) => s.napPassCode === code);
  const pick = sessions.find((s) => s.status === 'unpaid')
            || sessions.find((s) => s.status === 'open')
            || sessions.filter((s) => s.status === 'paid' || s.status === 'free')
                       .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
  return {
    napPass: { code, blocked: sessions.some((s) => s.status === 'unpaid') },   // BR-03
    session: pick ? present(pick) : null,
  };
}

/** Price with a discount code, before paying. */
export async function previewPayment(sessionId, discountCode) {
  await delay(200);
  const session = allSessions().find((s) => s.id === sessionId);
  if (!session || session.status !== 'unpaid') throw new ApiError('session_not_payable', 409);
  const discount = checkDiscount(discountCode, findNapPass(session.napPassCode));
  return present(session, discount);
}

/** Card check – format only (BR-13). */
function checkCard(card) {
  const number = String(card?.number ?? '').replace(/\s/g, '');
  if (!/^\d{16}$/.test(number)) throw new ApiError('card_number_invalid', 400);
  const m = /^(\d{2})\/(\d{2})$/.exec(card.expiry ?? '');
  const month = m ? Number(m[1]) : 0;
  if (!m || month < 1 || month > 12) throw new ApiError('card_expiry_invalid', 400);
  const endOfMonth = new Date(2000 + Number(m[2]), month, 1);   // first day of the next month
  if (endOfMonth <= new Date()) throw new ApiError('card_expired', 400);
  if (!/^\d{3}$/.test(card.cvc ?? '')) throw new ApiError('card_cvc_invalid', 400);
  return number.slice(-4);
}

export async function paySession(sessionId, { discountCode = null, card = null } = {}) {
  await delay(700);
  const session = allSessions().find((s) => s.id === sessionId);
  if (!session || session.status !== 'unpaid') throw new ApiError('session_not_payable', 409);
  const napPass = findNapPass(session.napPassCode);
  const discount = checkDiscount(discountCode, napPass);
  const price = calculatePrice({ start: session.startedAt, end: session.endedAt, pricing, discount });

  const free = price.totalH === 0;                       // BR-12: 0 CZK → no card needed
  const cardLast4 = free ? null : checkCard(card);

  const payments = storage.get('mock.payments') || {};
  payments[session.id] = {
    status: free ? 'free' : 'paid',
    paidAt: new Date().toISOString(),
    discountCode: discount?.code ?? null,
    price,
    cardLast4,
  };
  storage.set('mock.payments', payments);
  if (discount?.oncePerNapPass) {
    const used = storage.get('mock.usedOnce') || {};
    used[napPass.code] = [...(used[napPass.code] || []), discount.code];
    storage.set('mock.usedOnce', used);
  }
  const stillBlocked = allSessions().some((s) => s.napPassCode === napPass.code && s.status === 'unpaid');
  return { session: present({ ...session, ...payments[session.id] }), napPassUnblocked: !stillBlocked };
}

/** Demo helper: forget all payments made in this browser. */
export function resetMockPayments() {
  storage.set('mock.payments', {});
  storage.set('mock.usedOnce', {});
}
