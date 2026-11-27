// Fake API: behaves like the real backend, but everything happens in the browser.
// "Database" = localStorage, so created NapPasses and payments survive a page reload.
import { ApiError } from '../errors.js';
import { locations, pricing, discounts, demoNapPasses, demoSessions, MOCK_SMS_CODE } from './mock-data.js';
import { calculatePrice } from '../pricing.js';
import { storage } from '../utils.js';

/** Wait a bit so the page behaves like a real network call (shows loading states). */
const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

const PHONE_RE = /^\+[1-9]\d{7,14}$/;
// No 0/O/1/I so the code is easy to read and type
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newNapPassCode() {
  let code = 'NP-';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

// ---- Locations & prices -----------------------------------------------------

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

// ---- NapPass with phone verification (FR-01, BR-16) -------------------------

const pendingCodes = new Map(); // phone → { attempts, expiresAt }

export async function requestPhoneCode(phone) {
  await delay();
  if (!PHONE_RE.test(phone)) throw new ApiError('phone_invalid', 400);
  pendingCodes.set(phone, { attempts: 0, expiresAt: Date.now() + 10 * 60 * 1000 });
  console.info(`[mock SMS] Code for ${phone}: ${MOCK_SMS_CODE}`);
  return { sent: true, demoCode: MOCK_SMS_CODE };
}

export async function verifyPhoneCode(phone, code) {
  await delay();
  const pending = pendingCodes.get(phone);
  if (!pending || Date.now() > pending.expiresAt) throw new ApiError('code_expired', 400);
  if (pending.attempts >= 5) throw new ApiError('too_many_attempts', 429);
  if (code !== MOCK_SMS_CODE) {
    pending.attempts++;
    throw new ApiError('code_invalid', 400);
  }
  pendingCodes.delete(phone);

  // One NapPass per phone: return the existing one if there is one
  const napPasses = storage.get('mock.napPasses') || {};
  const demo = demoNapPasses.find((np) => np.phone === phone);
  if (demo) return { napPass: { code: demo.code, phone }, existing: true };
  if (napPasses[phone]) return { napPass: napPasses[phone], existing: true };

  const napPass = { code: newNapPassCode(), phone, createdAt: new Date().toISOString() };
  napPasses[phone] = napPass;
  storage.set('mock.napPasses', napPasses);
  return { napPass, existing: false };
}

// ---- Stays & payment (FR-02, FR-03, UC-03) ----------------------------------

function findNapPass(code) {
  const created = Object.values(storage.get('mock.napPasses') || {});
  return demoNapPasses.find((np) => np.code === code)
      || created.find((np) => np.code === code)
      || null;
}

/** Demo sessions + what was paid in this browser (saved in localStorage) */
function allSessions() {
  const payments = storage.get('mock.payments') || {};
  return demoSessions().map((s) => (payments[s.id] ? { ...s, ...payments[s.id] } : s));
}

/** Check a discount code for this NapPass (BR-09, BR-10, BR-17). Returns the discount or throws. */
function checkDiscount(code, napPass) {
  if (!code) return null;
  const d = discounts.find((x) => x.code === code.trim().toUpperCase());
  if (!d || !d.active) throw new ApiError('discount_not_found', 400);
  if (d.validUntil && new Date(`${d.validUntil}T23:59:59+01:00`) < new Date()) {
    throw new ApiError('discount_expired', 400);
  }
  if (d.audience === 'students' && !napPass.isStudent) throw new ApiError('discount_students_only', 400);
  const used = storage.get('mock.usedOnce') || {};
  if (d.oncePerNapPass && used[napPass.code]?.includes(d.code)) throw new ApiError('discount_already_used', 400);
  return d;
}

/** Session as the API sends it: with the price (running price if still inside). */
function present(session, discount = null) {
  const end = session.endedAt ?? new Date();
  const price = session.status === 'paid' || session.status === 'free'
    ? session.price ?? calculatePrice({ start: session.startedAt, end, pricing })
    : calculatePrice({ start: session.startedAt, end, pricing, discount });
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
