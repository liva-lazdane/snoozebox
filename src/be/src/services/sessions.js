// Stays: look up, price, discount code, payment (FR-02, FR-03, BR-03, BR-09 to BR-13).
import { withTransaction } from '../db.js';
import { calculatePrice, applyDiscount } from '../lib/pricing.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as sessions from '../repositories/sessions.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as discounts from '../repositories/discounts.js';
import * as users from '../repositories/users.js';
import { getPricing } from './pricing.js';

/**
 * A stay as the API sends it (see Session in docs/openapi.yaml).
 * - finished stay: the price saved when the user left (snapshot), optionally with a discount code
 * - running stay:  the price "so far", calculated with the current tariffs
 */
export function present(row, pricing, discount = null) {
  const end = row.ended_at ?? new Date();
  const minutes = Math.floor((end - row.started_at) / 60_000);
  let price;
  if (row.ended_at) {
    const subtotalH = row.base_price_h - row.long_stay_off_h;
    const base = { units: row.units, basePriceH: row.base_price_h, longStayOffH: row.long_stay_off_h, subtotalH };
    price = discount
      ? { ...base, ...applyDiscount(subtotalH, discount) }
      : { ...base, discountOffH: row.discount_off_h, totalH: row.final_price_h };
  } else {
    price = calculatePrice({ start: row.started_at, end, pricing });
  }
  return {
    id: row.id,
    napPassCode: row.nap_pass_code,
    podId: row.pod_id,
    location: row.location_name,
    pod: row.pod_label,
    startedAt: row.started_at.toISOString(),
    endedAt: row.ended_at?.toISOString() ?? null,
    minutes,
    overstay: !row.ended_at && minutes > pricing.maxStayMinutes,   // BR-14
    status: row.payment_status,
    paidAt: row.paid_at?.toISOString() ?? null,
    discountCode: discount?.code ?? row.discount_code ?? null,
    price,
  };
}

/** FR-02: NapPass + its most important stay (unpaid → running → last paid) */
export async function lookupNapPass(rawCode) {
  const code = validate.napPassCode(rawCode);
  const napPass = validate.NAPPASS_RE.test(code) ? await napPasses.findByCode(code) : null;
  if (!napPass) throw notFound('nappass_not_found');
  const [list, pricing] = await Promise.all([sessions.listByNapPass(napPass.id), getPricing()]);
  const pick = list.find((s) => s.payment_status === 'unpaid')
            ?? list.find((s) => s.payment_status === 'open')
            ?? list.find((s) => ['paid', 'free'].includes(s.payment_status));
  return {
    napPass: { code: napPass.code, blocked: list.some((s) => s.payment_status === 'unpaid') },   // BR-03
    session: pick ? present(pick, pricing) : null,
  };
}

/** BR-09, BR-10, BR-17: may this NapPass use this discount code? Returns the discount or throws. */
export async function checkDiscount(rawCode, session, db) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!code) return null;
  const d = await discounts.findByCode(code, db);
  if (!d || !d.active) throw badRequest('discount_not_found');
  if (d.expired) throw badRequest('discount_expired');
  if (d.audience === 'students') {
    const owner = session.owner_id ? await users.findById(session.owner_id, db) : null;
    if (!owner?.isic_number) throw badRequest('discount_students_only');
  }
  if (d.audience === 'assigned' && !(await discounts.isAssigned(d.id, session.owner_id, db))) {
    throw badRequest('discount_not_assigned');
  }
  if (d.once_per_nap_pass && (await discounts.usedByNapPass(d.id, session.nap_pass_id, db))) {
    throw badRequest('discount_already_used');
  }
  return d;
}

async function findPayable(rawId, db, options) {
  const session = await sessions.findById(validate.id(rawId, 'session_not_payable'), db, options);
  if (!session || session.payment_status !== 'unpaid') throw conflict('session_not_payable');
  return session;
}

/** Price with a discount code before paying */
export async function previewPayment(rawId, discountCode) {
  const session = await findPayable(rawId);
  const discount = await checkDiscount(discountCode, session);
  return present(session, await getPricing(), discount);
}

/** BR-13: card stub – only the format is checked; we keep only the last 4 digits */
function checkCard(card) {
  const number = String(card?.number ?? '').replace(/\s/g, '');
  if (!/^\d{16}$/.test(number)) throw badRequest('card_number_invalid');
  const m = /^(\d{2})\/(\d{2})$/.exec(String(card?.expiry ?? ''));
  const month = m ? Number(m[1]) : 0;
  if (!m || month < 1 || month > 12) throw badRequest('card_expiry_invalid');
  if (new Date(2000 + Number(m[2]), month, 1) <= new Date()) throw badRequest('card_expired');
  if (!/^\d{3}$/.test(String(card?.cvc ?? ''))) throw badRequest('card_cvc_invalid');
  return number.slice(-4);
}

/** FR-03: pay a stay. Runs in a transaction and LOCKS the stay, so it can never be paid twice. */
export async function paySession(rawId, { discountCode = null, card = null } = {}) {
  return withTransaction(async (db) => {
    const session = await findPayable(rawId, db, { forUpdate: true });
    const discount = await checkDiscount(discountCode, session, db);
    const subtotalH = session.base_price_h - session.long_stay_off_h;
    const { discountOffH, totalH } = applyDiscount(subtotalH, discount);
    const free = totalH === 0;                                   // BR-12: 0 CZK → no card
    const cardLast4 = free ? null : checkCard(card);

    await sessions.markPaid({ id: session.id, status: free ? 'free' : 'paid', discount, discountOffH, totalH }, db);
    if (!free) await sessions.insertPayment({ sessionId: session.id, amountH: totalH, cardLast4 }, db);

    const updated = await sessions.findById(session.id, db);
    const stillBlocked = await sessions.hasUnpaid(session.nap_pass_id, db);
    return { session: present(updated, await getPricing(db)), napPassUnblocked: !stillBlocked };
  });
}
