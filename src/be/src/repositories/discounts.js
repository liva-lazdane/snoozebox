// SQL for discount codes (BR-09, BR-10).
import { pool } from '../db.js';

// "expired" is calculated in Prague time: the code works until the end of valid_until
const SELECT = `
  SELECT d.*, to_char(d.valid_until, 'YYYY-MM-DD') AS valid_until_text,   -- as text: no time zone shift
         (d.valid_until IS NOT NULL AND d.valid_until < (now() AT TIME ZONE 'Europe/Prague')::date) AS expired,
         COALESCE((SELECT array_agg(u.email ORDER BY u.email) FROM discount_assignments a JOIN users u ON u.id = a.user_id
                   WHERE a.discount_id = d.id), '{}') AS assigned_emails
  FROM discounts d`;

export async function findByCode(code, db = pool) {
  const { rows } = await db.query(`${SELECT} WHERE d.code = $1`, [code]);
  return rows[0] ?? null;
}

export async function listAll(db = pool) {
  const { rows } = await db.query(`${SELECT} ORDER BY d.id`);
  return rows;
}

export async function isAssigned(discountId, userId, db = pool) {
  if (!userId) return false;
  const { rows } = await db.query(
    'SELECT EXISTS (SELECT 1 FROM discount_assignments WHERE discount_id = $1 AND user_id = $2) AS x', [discountId, userId]);
  return rows[0].x;
}

/** "Once per NapPass" (FIRSTNAP): was it already used on a paid stay of this NapPass? */
export async function usedByNapPass(discountId, napPassId, db = pool) {
  const { rows } = await db.query(`
    SELECT EXISTS (SELECT 1 FROM sessions WHERE discount_id = $1 AND nap_pass_id = $2
                   AND payment_status IN ('paid', 'free')) AS x`, [discountId, napPassId]);
  return rows[0].x;
}

/** Discounts this account may use right now (for the account page, FR-12) */
export async function listForUser(userId, isStudent, db = pool) {
  const { rows } = await db.query(`${SELECT}
    WHERE d.active AND NOT (d.valid_until IS NOT NULL AND d.valid_until < (now() AT TIME ZONE 'Europe/Prague')::date)
      AND (d.audience = 'public'
           OR (d.audience = 'students' AND $2)
           OR (d.audience = 'assigned' AND EXISTS (SELECT 1 FROM discount_assignments a WHERE a.discount_id = d.id AND a.user_id = $1)))
    ORDER BY d.id`, [userId, isStudent]);
  return rows;
}

export async function insert(d, db) {
  const { rows } = await db.query(`
    INSERT INTO discounts (code, type, value, audience, once_per_nap_pass, active, valid_until)
    VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [d.code, d.type, d.value, d.audience, d.oncePerNapPass, d.active, d.validUntil]);
  return rows[0].id;
}

export async function update(id, d, db) {
  await db.query(`
    UPDATE discounts SET code = $2, type = $3, value = $4, audience = $5, once_per_nap_pass = $6,
           active = $7, valid_until = $8 WHERE id = $1`,
    [id, d.code, d.type, d.value, d.audience, d.oncePerNapPass, d.active, d.validUntil]);
}

export async function setAssignments(discountId, userIds, db) {
  await db.query('DELETE FROM discount_assignments WHERE discount_id = $1', [discountId]);
  for (const userId of userIds) {
    await db.query('INSERT INTO discount_assignments (discount_id, user_id) VALUES ($1, $2)', [discountId, userId]);
  }
}

export async function remove(id, db = pool) {
  const { rowCount } = await db.query('DELETE FROM discounts WHERE id = $1', [id]);
  return rowCount > 0;
}
