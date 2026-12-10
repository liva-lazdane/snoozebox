// Fake API: behaves like the real backend, but everything happens in the browser.
// Data lives in the mock "database" (mock-db.js) and in localStorage, so it survives a reload.
import { ApiError } from '../errors.js';
import { locations, demoUsers, MOCK_SMS_CODE } from './mock-data.js';
import { db, saveDb, resetDb, nextId } from './mock-db.js';
import { calculatePrice } from '../pricing.js';
import { storage } from '../utils.js';

/** Wait a bit so the page behaves like a real network call (shows loading states). */
const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISIC_RE = /^[A-Z]\d{12}[A-Z]$/;           // BR-17: letter + 12 digits + letter
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MIN_PASSWORD = 8;
// No 0/O/1/I so the code is easy to read and type
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length) {
  let code = '';
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}
/** Prices for calculations: only ACTIVE tariffs. (To change prices, edit db().pricing directly.) */
const pricing = () => ({ ...db().pricing, tariffs: db().pricing.tariffs.filter((t) => t.active !== false) });
const discounts = () => db().discounts;

// ============================================================================
// Accounts + NapPasses ("tables")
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

/** All NapPasses: demo ones (in the db) + ones created on the home page (stored by phone) */
function napPasses() {
  return [...db().napPasses, ...Object.values(storage.get('mock.napPasses') || {})];
}

function saveNapPass(napPass) {
  const i = db().napPasses.findIndex((np) => np.code === napPass.code);
  if (i >= 0) {
    db().napPasses[i] = napPass;
    saveDb();
    return;
  }
  const created = storage.get('mock.napPasses') || {};
  created[napPass.phone] = napPass;
  storage.set('mock.napPasses', created);
}

const findNapPass = (code) => napPasses().find((np) => np.code === code) || null;

/** BR-17: a NapPass gets student discounts if its account has an ISIC number */
function isStudentNapPass(napPass) {
  const owner = users().find((u) => u.id === napPass?.userId);
  return Boolean(owner?.isic);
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
function requireOperator() {
  const user = requireUser();
  if (user.role !== 'operator') throw new ApiError('forbidden', 403);
  return user;
}

// ============================================================================
// Locations & prices (public)
// ============================================================================

export async function getLocations() {
  await delay();
  return locations.map((loc) => {
    const pods = db().pods.filter((p) => p.locationId === loc.id);
    return {
      id: loc.id, name: loc.name, city: loc.city,
      podsTotal: pods.length,
      podsFree: pods.filter((p) => p.state === 'free').length,
    };
  });
}

export async function getPricing() {
  await delay(150);
  return structuredClone(pricing());
}

// ============================================================================
// Phone verification (FR-01, FR-05, BR-16)
// ============================================================================

const pendingCodes = new Map(); // phone → { attempts, expiresAt }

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
    ? db().sessions.filter((s) => s.napPassCode === napPass.code)
        .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
        .map((s) => present(s))
    : [];
  const used = db().usedOnce[napPass?.code] || [];
  const myDiscounts = discounts()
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

const findDiscount = (code) => discounts().find((x) => x.code === String(code).trim().toUpperCase()) || null;

/** Check a discount code for this NapPass (BR-09, BR-10, BR-17). Returns the discount or throws. */
function checkDiscount(code, napPass) {
  if (!code) return null;
  const d = findDiscount(code);
  if (!d || !d.active) throw new ApiError('discount_not_found', 400);
  if (d.validUntil && new Date(`${d.validUntil}T23:59:59+01:00`) < new Date()) throw new ApiError('discount_expired', 400);
  if (d.audience === 'students' && !isStudentNapPass(napPass)) throw new ApiError('discount_students_only', 400);
  if (d.audience === 'assigned' && !d.assignedTo?.includes(napPass.userId)) throw new ApiError('discount_not_assigned', 400);
  if (d.oncePerNapPass && db().usedOnce[napPass.code]?.includes(d.code)) throw new ApiError('discount_already_used', 400);
  return d;
}

/** Session as the API sends it: with the price (running price if still inside). */
function present(session, discount = null) {
  const end = session.endedAt ? new Date(session.endedAt) : new Date();
  let price = session.price;
  if (!price) {
    const used = discount ?? (session.discountCode ? findDiscount(session.discountCode) : null);
    price = calculatePrice({ start: session.startedAt, end, pricing: pricing(), discount: used });
  }
  const minutes = Math.floor((end - new Date(session.startedAt)) / 60_000);
  return {
    id: session.id,
    napPassCode: session.napPassCode,
    podId: session.podId,
    location: session.location,
    pod: session.pod,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    minutes,
    overstay: !session.endedAt && minutes > pricing().maxStayMinutes,   // BR-14
    status: session.status,
    paidAt: session.paidAt ?? null,
    discountCode: discount?.code ?? session.discountCode ?? null,
    price,
  };
}

/**
 * Look up a NapPass and its most important stay:
 * unpaid first (must be paid), then a stay that is still running, then the last paid one.
 */
// Same rate limit as the real backend: max. 60 look-ups per 15 minutes (stops guessing codes)
const LOOKUP_MAX = 60;
const lookupTimes = [];

export async function lookupNapPass(rawCode) {
  await delay();
  const now = Date.now();
  while (lookupTimes.length && lookupTimes[0] < now - 15 * 60_000) lookupTimes.shift();
  lookupTimes.push(now);
  if (lookupTimes.length > LOOKUP_MAX) throw new ApiError('too_many_attempts', 429);
  const code = String(rawCode).trim().toUpperCase();
  if (!findNapPass(code)) throw new ApiError('nappass_not_found', 404);

  const sessions = db().sessions.filter((s) => s.napPassCode === code);
  const pick = sessions.find((s) => s.status === 'unpaid')
            || sessions.find((s) => s.status === 'open')
            || sessions.filter((s) => s.status === 'paid' || s.status === 'free')
                       .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
  return {
    napPass: { code, blocked: sessions.some((s) => s.status === 'unpaid') },   // BR-03
    session: pick ? present(pick) : null,
  };
}

/**
 * Same security rule as the real backend: the stay id alone is not enough, the NapPass code
 * must match. Unknown id or wrong/missing code → always 404 session_not_found.
 */
function findPayable(sessionId, napPassCode) {
  const code = String(napPassCode ?? '').trim().toUpperCase();
  const session = db().sessions.find((s) => s.id === sessionId);
  if (!session || !code || session.napPassCode !== code) throw new ApiError('session_not_found', 404);
  if (session.status !== 'unpaid') throw new ApiError('session_not_payable', 409);
  return session;
}

/** Price with a discount code, before paying. */
export async function previewPayment(sessionId, { discountCode = null, napPassCode = null } = {}) {
  await delay(200);
  const session = findPayable(sessionId, napPassCode);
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

export async function paySession(sessionId, { discountCode = null, card = null, napPassCode = null } = {}) {
  await delay(700);
  const session = findPayable(sessionId, napPassCode);
  const napPass = findNapPass(session.napPassCode);
  const discount = checkDiscount(discountCode, napPass);
  const price = calculatePrice({ start: session.startedAt, end: session.endedAt, pricing: pricing(), discount });

  const free = price.totalH === 0;                       // BR-12: 0 CZK → no card needed
  const cardLast4 = free ? null : checkCard(card);

  Object.assign(session, {
    status: free ? 'free' : 'paid', paidAt: new Date().toISOString(),
    discountCode: discount?.code ?? null, price, cardLast4,
  });
  if (discount?.oncePerNapPass) {
    db().usedOnce[napPass.code] = [...(db().usedOnce[napPass.code] || []), discount.code];
  }
  saveDb();
  const stillBlocked = db().sessions.some((s) => s.napPassCode === napPass.code && s.status === 'unpaid');
  return { session: present(session), napPassUnblocked: !stillBlocked };
}

/** Demo helper: back to the original demo data (pods, stays, prices, discounts). */
export function resetMockPayments() {
  resetDb();
}

// ============================================================================
// Operator: live pod map (FR-23 to FR-26)
// ============================================================================

function podView(pod) {
  const loc = locations.find((l) => l.id === pod.locationId);
  const session = db().sessions.find((s) => s.podId === pod.id && s.status === 'open');
  return {
    id: pod.id, label: pod.label, state: pod.state, door: pod.door,
    stateChangedAt: pod.stateChangedAt,
    locationId: loc.id, locationName: loc.name,
    session: session ? present(session) : null,
  };
}

export async function getPods() {
  await delay(150);
  requireOperator();
  return {
    maxStayMinutes: pricing().maxStayMinutes,
    locations: locations.map((loc) => ({
      id: loc.id, name: loc.name, city: loc.city,
      pods: db().pods.filter((p) => p.locationId === loc.id).map(podView),
    })),
  };
}

/** Allowed state changes for the operator (BR-04, BR-05). "occupied" only comes from the terminal. */
const OPERATOR_TRANSITIONS = {
  cleaning: ['free', 'out_of_order'],
  free: ['out_of_order'],
  out_of_order: ['free'],
  occupied: [],
};

export async function setPodState(podId, state) {
  await delay(200);
  requireOperator();
  const pod = db().pods.find((p) => p.id === podId);
  if (!pod) throw new ApiError('pod_not_found', 404);
  if (pod.state === 'occupied') throw new ApiError('pod_occupied', 409);
  if (!OPERATOR_TRANSITIONS[pod.state].includes(state)) throw new ApiError('invalid_transition', 409);
  pod.state = state;
  pod.stateChangedAt = new Date().toISOString();
  saveDb();
  return podView(pod);
}

/** FR-24: open / close the door by hand (e.g. to help someone). Every action is logged. */
export async function doorAction(podId, action) {
  await delay(200);
  const operator = requireOperator();
  const pod = db().pods.find((p) => p.id === podId);
  if (!pod) throw new ApiError('pod_not_found', 404);
  if (!['open', 'close'].includes(action)) throw new ApiError('invalid_action', 400);
  pod.door = action === 'open' ? 'open' : 'closed';
  db().doorEvents.unshift({ id: nextId(), podId, action, reason: 'manual', by: operator.name, at: new Date().toISOString() });
  db().doorEvents.length = Math.min(db().doorEvents.length, 200);
  saveDb();
  return podView(pod);
}

export async function getDoorEvents(podId) {
  await delay(100);
  requireOperator();
  return db().doorEvents.filter((e) => e.podId === podId).slice(0, 6);
}

// ============================================================================
// Operator: all stays (FR-22)
// ============================================================================

export async function getAllSessions({ locationId = null, status = null } = {}) {
  await delay();
  requireOperator();
  return db().sessions
    .filter((s) => !locationId || Math.floor(s.podId / 100) === Number(locationId))
    .filter((s) => !status || s.status === status)
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
    .map((s) => present(s));
}

// ============================================================================
// Operator: tariffs, long-stay steps, limits (FR-20, FR-27)
// ============================================================================

const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
function covers(t, minute) {
  const from = toMin(t.startsAt);
  const to = toMin(t.endsAt);
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}

/** Every quarter hour of the day must have exactly one active tariff (otherwise no price can be calculated). */
function checkTariffs(list) {
  for (const t of list) {
    if (!String(t.name ?? '').trim()) throw new ApiError('tariff_name_required', 400);
    if (!TIME_RE.test(t.startsAt) || !TIME_RE.test(t.endsAt) || t.startsAt === t.endsAt) throw new ApiError('tariff_time_invalid', 400);
    if (!Number.isInteger(t.pricePerUnitH) || t.pricePerUnitH <= 0) throw new ApiError('tariff_price_invalid', 400);
  }
  const active = list.filter((t) => t.active !== false);
  for (let m = 0; m < 1440; m += 15) {
    const n = active.filter((t) => covers(t, m)).length;
    if (n === 0) throw new ApiError('tariffs_gap', 400);
    if (n > 1) throw new ApiError('tariffs_overlap', 400);
  }
}

export async function getTariffs() {
  await delay(150);
  requireOperator();
  return structuredClone(db().pricing.tariffs);
}

/** Save the whole tariff list at once (so the "no gap / no overlap" check works). */
export async function saveTariffs(list) {
  await delay();
  requireOperator();
  const clean = list.map((t) => ({
    id: t.id ?? nextId(), name: String(t.name ?? '').trim(), pricePerUnitH: Number(t.pricePerUnitH),
    startsAt: t.startsAt, endsAt: t.endsAt, active: t.active !== false,
  }));
  checkTariffs(clean);
  db().pricing.tariffs = clean;
  saveDb();
  return structuredClone(clean);
}

export async function getSettings() {
  await delay(150);
  requireOperator();
  const p = pricing();
  return { longStaySteps: structuredClone(p.longStaySteps), maxStayMinutes: p.maxStayMinutes, unitMinutes: p.unitMinutes };
}

export async function saveSettings({ longStaySteps, maxStayMinutes }) {
  await delay();
  requireOperator();
  const steps = [...longStaySteps].map((s) => ({ fromMinute: Number(s.fromMinute), percentOff: Number(s.percentOff) }))
    .sort((a, b) => a.fromMinute - b.fromMinute);
  if (!steps.length || steps[0].fromMinute !== 0) throw new ApiError('steps_must_start_at_zero', 400);
  if (steps.some((s) => !Number.isInteger(s.percentOff) || s.percentOff < 0 || s.percentOff > 90)) throw new ApiError('steps_percent_invalid', 400);
  if (new Set(steps.map((s) => s.fromMinute)).size !== steps.length) throw new ApiError('steps_duplicate', 400);
  if (!Number.isInteger(maxStayMinutes) || maxStayMinutes < 60 || maxStayMinutes > 24 * 60) throw new ApiError('max_stay_invalid', 400);
  Object.assign(db().pricing, { longStaySteps: steps, maxStayMinutes });
  saveDb();
  return getSettings();
}

// ============================================================================
// Operator: discount codes (FR-21)
// ============================================================================

export async function getDiscounts() {
  await delay(150);
  requireOperator();
  return discounts().map((d) => ({
    ...structuredClone(d),
    assignedEmails: (d.assignedTo || []).map((id) => users().find((u) => u.id === id)?.email).filter(Boolean),
  }));
}

export async function saveDiscount(input, originalCode = null) {
  await delay();
  requireOperator();
  const code = String(input.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new ApiError('discount_code_invalid', 400);
  if (code !== originalCode && findDiscount(code)) throw new ApiError('discount_code_taken', 409);
  if (!['percent', 'fixed'].includes(input.type)) throw new ApiError('discount_type_invalid', 400);
  const value = Number(input.value);
  if (!Number.isInteger(value) || value <= 0 || (input.type === 'percent' && value > 100)) throw new ApiError('discount_value_invalid', 400);
  if (!['public', 'students', 'assigned'].includes(input.audience)) throw new ApiError('discount_audience_invalid', 400);
  let assignedTo = [];
  if (input.audience === 'assigned') {
    const emails = (input.assignedEmails || []).map((e) => e.trim().toLowerCase()).filter(Boolean);
    const found = emails.map((e) => users().find((u) => u.email === e));
    if (!emails.length || found.some((u) => !u)) throw new ApiError('discount_emails_invalid', 400);
    assignedTo = found.map((u) => u.id);
  }
  const discount = {
    code, type: input.type, value, audience: input.audience, assignedTo,
    oncePerNapPass: Boolean(input.oncePerNapPass), active: input.active !== false,
    validUntil: input.validUntil || null,
  };
  const list = discounts();
  const i = list.findIndex((d) => d.code === (originalCode ?? code));
  if (i >= 0) list[i] = discount; else list.push(discount);
  saveDb();
  return discount;
}

export async function deleteDiscount(code) {
  await delay();
  requireOperator();
  db().discounts = discounts().filter((d) => d.code !== code);
  saveDb();
  return { ok: true };
}

// ============================================================================
// Operator: students (FR-28)
// ============================================================================

export async function getStudents() {
  await delay(150);
  requireOperator();
  return users().filter((u) => u.isic).map((u) => ({ id: u.id, name: u.name, email: u.email, isic: u.isic }));
}

export async function removeStudent(userId) {
  await delay();
  requireOperator();
  const user = users().find((u) => u.id === userId);
  if (!user) throw new ApiError('user_not_found', 404);
  saveUser({ ...user, isic: null });
  return { ok: true };
}

// ============================================================================
// Pod terminal (FR-30 to FR-34). The real terminal sends an API key (FR-34);
// the virtual terminal in the browser is used by a signed-in operator (ADR-08).
// ============================================================================

const REMINDER_MINUTES = 30;   // FR-33: reminder 30 min before the max. stay

function terminalPod(podId) {
  const pod = db().pods.find((p) => p.id === Number(podId));
  if (!pod) throw new ApiError('pod_not_found', 404);
  return pod;
}

function logDoor(pod, reason) {
  pod.door = 'closed';   // the door opens for a moment and closes again by itself
  db().doorEvents.unshift({ id: nextId(), podId: pod.id, action: 'open', reason, by: null, at: new Date().toISOString() });
}

/** State of one pod, as the terminal screen needs it */
export async function getTerminalPod(podId) {
  await delay(120);
  requireOperator();
  const view = podView(terminalPod(podId));
  return { ...view, maxStayMinutes: pricing().maxStayMinutes, reminderMinutes: REMINDER_MINUTES };
}

/** FR-31: someone scans a NapPass at the door → BR-01 decides if the door opens */
export async function terminalEnter(podId, rawCode) {
  await delay(250);
  requireOperator();
  const pod = terminalPod(podId);
  const code = String(rawCode ?? '').trim().toUpperCase();
  const napPass = findNapPass(code);
  if (!napPass) throw new ApiError('nappass_not_found', 404);
  if (pod.state !== 'free') throw new ApiError('pod_not_available', 409);
  const mine = db().sessions.filter((s) => s.napPassCode === code);
  if (mine.some((s) => s.status === 'unpaid')) throw new ApiError('nappass_blocked', 409);   // BR-03
  if (mine.some((s) => s.status === 'open')) throw new ApiError('nappass_in_use', 409);      // one stay at a time

  const loc = locations.find((l) => l.id === pod.locationId);
  const session = {
    id: nextId(), napPassCode: code, podId: pod.id, location: loc.name, pod: pod.label,
    startedAt: new Date().toISOString(), endedAt: null, status: 'open',
  };
  db().sessions.push(session);
  pod.state = 'occupied';
  pod.stateChangedAt = session.startedAt;
  logDoor(pod, 'entry');
  saveDb();
  return { door: 'open', session: present(session) };
}

/** FR-32: "Leave pod" → the door ALWAYS opens (BR-02), the stay ends, pod goes to cleaning (BR-04) */
export async function terminalExit(podId) {
  await delay(250);
  requireOperator();
  const pod = terminalPod(podId);
  const session = db().sessions.find((s) => s.podId === pod.id && s.status === 'open');
  logDoor(pod, 'exit');   // even without a session: nobody is ever locked in
  if (!session) {
    saveDb();
    return { door: 'open', session: null };
  }
  session.endedAt = new Date().toISOString();
  session.price = calculatePrice({ start: session.startedAt, end: session.endedAt, pricing: pricing() });
  session.status = session.price.totalH === 0 ? 'free' : 'unpaid';   // BR-12
  pod.state = 'cleaning';
  pod.stateChangedAt = session.endedAt;
  saveDb();
  return { door: 'open', session: present(session) };
}

// ============================================================================
// Reservations (bonus) – only with the real backend (USE_MOCK = false)
// ============================================================================
const notInMock = async () => { await delay(100); throw new ApiError('not_available_in_mock', 501); };
export const getMyReservations = notInMock;
export const createReservation = notInMock;
export const cancelReservation = notInMock;
export const getAllReservations = notInMock;
