// SQL for reservations (BR-18 to BR-25).
// The hold window (10 min before → 15 min after the start) comes from services/reservations.js.
import { pool } from '../db.js';

const SELECT = `
  SELECT r.*, l.name AS location_name, np.code AS nap_pass_code, u.name AS user_name
  FROM reservations r
  JOIN locations l ON l.id = r.location_id
  JOIN nap_passes np ON np.id = r.nap_pass_id
  LEFT JOIN users u ON u.id = np.user_id`;

/** BR-24: active reservations whose hold window is over become "no_show" (deposit kept). */
export async function expireOld(holdAfterMin, db = pool) {
  await db.query(`
    UPDATE reservations SET status = 'no_show', closed_at = now()
    WHERE status = 'active' AND starts_at + make_interval(mins => $1) < now()`, [holdAfterMin]);
}

export async function findById(id, db = pool, { forUpdate = false } = {}) {
  const { rows } = await db.query(`${SELECT} WHERE r.id = $1 ${forUpdate ? 'FOR UPDATE OF r' : ''}`, [id]);
  return rows[0] ?? null;
}

export async function listByNapPass(napPassId, db = pool) {
  // the active one first, then the most recently made ones
  const { rows } = await db.query(
    `${SELECT} WHERE r.nap_pass_id = $1 ORDER BY (r.status = 'active') DESC, r.created_at DESC LIMIT 20`, [napPassId]);
  return rows;
}

/** For the operator: all active ones + everything closed in the last 24 hours */
export async function listForOperator(db = pool) {
  const { rows } = await db.query(`${SELECT}
    WHERE r.status = 'active' OR r.closed_at > now() - interval '24 hours'
    ORDER BY (r.status = 'active') DESC, r.starts_at`);
  return rows;
}

export async function hasActive(napPassId, db = pool) {
  const { rows } = await db.query(
    "SELECT EXISTS (SELECT 1 FROM reservations WHERE nap_pass_id = $1 AND status = 'active') AS x", [napPassId]);
  return rows[0].x;
}

/** BR-22: active reservations at this location whose hold windows overlap a new one at startsAt */
export async function countOverlapping(locationId, startsAt, windowMin, db = pool) {
  const { rows } = await db.query(`
    SELECT count(*)::int AS n FROM reservations
    WHERE location_id = $1 AND status = 'active'
      AND abs(extract(epoch FROM starts_at - $2::timestamptz)) < $3 * 60`, [locationId, startsAt, windowMin]);
  return rows[0].n;
}

/** Reservations in their hold window RIGHT NOW, per location → Map(locationId → count) (BR-20, BR-21) */
export async function heldNow(holdBeforeMin, holdAfterMin, db = pool) {
  const { rows } = await db.query(`
    SELECT location_id, count(*)::int AS n FROM reservations
    WHERE status = 'active'
      AND now() BETWEEN starts_at - make_interval(mins => $1) AND starts_at + make_interval(mins => $2)
    GROUP BY location_id`, [holdBeforeMin, holdAfterMin]);
  return new Map(rows.map((r) => [r.location_id, r.n]));
}

/** The reservation this NapPass may use NOW at this location (in its hold window) */
export async function findUsable(napPassId, locationId, holdBeforeMin, holdAfterMin, db = pool) {
  const { rows } = await db.query(`${SELECT}
    WHERE r.nap_pass_id = $1 AND r.location_id = $2 AND r.status = 'active'
      AND now() BETWEEN r.starts_at - make_interval(mins => $3) AND r.starts_at + make_interval(mins => $4)
    FOR UPDATE OF r`, [napPassId, locationId, holdBeforeMin, holdAfterMin]);
  return rows[0] ?? null;
}

export async function create({ napPassId, locationId, startsAt, depositH, cardLast4 }, db) {
  const { rows } = await db.query(`
    INSERT INTO reservations (nap_pass_id, location_id, starts_at, deposit_h, card_last4)
    VALUES ($1, $2, $3, $4, $5) RETURNING id`, [napPassId, locationId, startsAt, depositH, cardLast4]);
  return rows[0].id;
}

export async function close(id, { status, refunded = false, sessionId = null }, db = pool) {
  await db.query(
    'UPDATE reservations SET status = $2, refunded = $3, session_id = $4, closed_at = now() WHERE id = $1',
    [id, status, refunded, sessionId]);
}

/** Pods that can be used at a location: free ones and all in service (not out of order) */
export async function podCounts(locationId, db = pool) {
  const { rows } = await db.query(`
    SELECT count(*) FILTER (WHERE state = 'free')::int AS free,
           count(*) FILTER (WHERE state <> 'out_of_order')::int AS in_service
    FROM pods WHERE location_id = $1`, [locationId]);
  return rows[0];
}

/** Lock the location row: two reservations at the same time cannot both take the last place */
export async function lockLocation(locationId, db) {
  const { rows } = await db.query('SELECT id FROM locations WHERE id = $1 FOR UPDATE', [locationId]);
  return rows[0] ?? null;
}
