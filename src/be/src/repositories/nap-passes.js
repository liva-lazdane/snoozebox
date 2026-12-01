// SQL for the "nap_passes" table.
import { pool } from '../db.js';

const COLUMNS = 'id, code, phone, user_id, created_at';

export async function findByCode(code, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM nap_passes WHERE code = $1`, [code]);
  return rows[0] ?? null;
}

export async function findByPhone(phone, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM nap_passes WHERE phone = $1`, [phone]);
  return rows[0] ?? null;
}

export async function findByUserId(userId, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM nap_passes WHERE user_id = $1`, [userId]);
  return rows[0] ?? null;
}

/** Insert a NapPass; returns null if the random code is already taken (caller tries again). */
export async function insert({ code, phone, userId = null }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO nap_passes (code, phone, user_id) VALUES ($1, $2, $3)
     ON CONFLICT (code) DO NOTHING RETURNING ${COLUMNS}`,
    [code, phone, userId],
  );
  return rows[0] ?? null;
}

export async function assignUser(id, userId, db = pool) {
  await db.query('UPDATE nap_passes SET user_id = $2 WHERE id = $1', [id, userId]);
}
