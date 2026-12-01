// SQL for stays (sessions) and payments.
import { pool } from '../db.js';

// One stay with everything the API needs: NapPass code, pod label, location name
const SELECT = `
  SELECT s.*, np.code AS nap_pass_code, np.user_id AS owner_id, p.label AS pod_label,
         p.location_id, l.name AS location_name
  FROM sessions s
  JOIN nap_passes np ON np.id = s.nap_pass_id
  JOIN pods p ON p.id = s.pod_id
  JOIN locations l ON l.id = p.location_id`;

export async function findById(id, db = pool, { forUpdate = false } = {}) {
  const { rows } = await db.query(`${SELECT} WHERE s.id = $1 ${forUpdate ? 'FOR UPDATE OF s' : ''}`, [id]);
  return rows[0] ?? null;
}

export async function listByNapPass(napPassId, db = pool) {
  const { rows } = await db.query(`${SELECT} WHERE s.nap_pass_id = $1 ORDER BY s.started_at DESC`, [napPassId]);
  return rows;
}

export async function listAll({ locationId = null, status = null } = {}, db = pool) {
  const { rows } = await db.query(`${SELECT}
    WHERE ($1::int IS NULL OR p.location_id = $1) AND ($2::text IS NULL OR s.payment_status = $2)
    ORDER BY s.started_at DESC LIMIT 500`, [locationId, status]);
  return rows;
}

export async function listOpen(db = pool) {
  const { rows } = await db.query(`${SELECT} WHERE s.ended_at IS NULL`);
  return rows;
}

export async function findOpenByPod(podId, db = pool) {
  const { rows } = await db.query(`${SELECT} WHERE s.pod_id = $1 AND s.ended_at IS NULL`, [podId]);
  return rows[0] ?? null;
}

/** BR-03: does this NapPass have an unpaid stay? */
export async function hasUnpaid(napPassId, db = pool) {
  const { rows } = await db.query(
    "SELECT EXISTS (SELECT 1 FROM sessions WHERE nap_pass_id = $1 AND payment_status = 'unpaid') AS x", [napPassId]);
  return rows[0].x;
}

export async function hasOpen(napPassId, db = pool) {
  const { rows } = await db.query(
    'SELECT EXISTS (SELECT 1 FROM sessions WHERE nap_pass_id = $1 AND ended_at IS NULL) AS x', [napPassId]);
  return rows[0].x;
}

export async function start({ napPassId, podId, reservationId = null, depositH = 0 }, db) {
  const { rows } = await db.query(
    'INSERT INTO sessions (nap_pass_id, pod_id, reservation_id, deposit_h) VALUES ($1, $2, $3, $4) RETURNING id',
    [napPassId, podId, reservationId, depositH]);
  return rows[0].id;
}

/** Leaving: end the stay and save the price snapshot. totalH = what is left to pay (after the deposit). */
export async function finish(id, price, db) {
  await db.query(`
    UPDATE sessions SET ended_at = now(), units = $2, base_price_h = $3, long_stay_off_h = $4,
           final_price_h = $5, payment_status = CASE WHEN $5 = 0 THEN 'free' ELSE 'unpaid' END,
           paid_at = CASE WHEN $5 = 0 THEN now() END
    WHERE id = $1`, [id, price.units, price.basePriceH, price.longStayOffH, price.totalH]);
}

export async function markPaid({ id, status, discount, discountOffH, totalH }, db) {
  await db.query(`
    UPDATE sessions SET payment_status = $2, paid_at = now(), discount_id = $3, discount_code = $4,
           discount_off_h = $5, final_price_h = $6
    WHERE id = $1`, [id, status, discount?.id ?? null, discount?.code ?? null, discountOffH, totalH]);
}

export async function insertPayment({ sessionId, amountH, cardLast4 }, db) {
  await db.query('INSERT INTO payments (session_id, amount_h, card_last4) VALUES ($1, $2, $3)',
    [sessionId, amountH, cardLast4]);
}
