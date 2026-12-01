// SQL for SMS codes (phone_verifications) and password reset links (password_resets).
// Only HASHES of codes and tokens are stored.
import { pool } from '../db.js';

// ---- SMS codes ----

export async function createPhoneCode({ phone, codeHash, minutesValid }, db = pool) {
  await db.query(
    `INSERT INTO phone_verifications (phone, code_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(mins => $3))`,
    [phone, codeHash, minutesValid],
  );
}

/** How many codes were sent to this phone in the last N minutes (SMS limit per number) */
export async function countRecentPhoneCodes(phone, minutes, db = pool) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM phone_verifications
     WHERE phone = $1 AND created_at > now() - make_interval(mins => $2)`,
    [phone, minutes],
  );
  return rows[0].n;
}

/** The newest code for this phone that is not used and not expired */
export async function latestValidPhoneCode(phone, db = pool) {
  const { rows } = await db.query(
    `SELECT id, code_hash, attempts FROM phone_verifications
     WHERE phone = $1 AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [phone],
  );
  return rows[0] ?? null;
}

export async function addPhoneCodeAttempt(id, db = pool) {
  await db.query('UPDATE phone_verifications SET attempts = attempts + 1 WHERE id = $1', [id]);
}

export async function markPhoneCodeUsed(id, db = pool) {
  await db.query('UPDATE phone_verifications SET used_at = now() WHERE id = $1', [id]);
}

// ---- Password reset links ----

export async function createReset({ userId, tokenHash, minutesValid }, db = pool) {
  await db.query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(mins => $3))`,
    [userId, tokenHash, minutesValid],
  );
}

/** Find a valid link and mark it used in ONE step – so a link can never be used twice */
export async function useReset(tokenHash, db = pool) {
  const { rows } = await db.query(
    `UPDATE password_resets SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [tokenHash],
  );
  return rows[0]?.user_id ?? null;
}
