// SQL for the "users" table (ADR-05: repositories = only SQL, no business rules).
// Every function takes an optional "db" (pool or transaction client).
import { pool } from '../db.js';

const COLUMNS = 'id, name, email, password_hash, role, isic_number, student_verified_at, created_at';

export async function findById(id, db = pool) {
  if (!Number.isInteger(id)) return null;
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findByEmail(email, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [email]);
  return rows[0] ?? null;
}

export async function create({ name, email, passwordHash }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
    [name, email, passwordHash],
  );
  return rows[0];
}

export async function updatePassword(id, passwordHash, db = pool) {
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
}

export async function setIsic(id, isic, db = pool) {
  await db.query(
    `UPDATE users SET isic_number = $2, student_verified_at = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
     WHERE id = $1`,
    [id, isic],
  );
}

export async function findByEmails(emails, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE email = ANY($1)`, [emails]);
  return rows;
}

export async function listStudents(db = pool) {
  const { rows } = await db.query(
    'SELECT id, name, email, isic_number FROM users WHERE isic_number IS NOT NULL ORDER BY name',
  );
  return rows;
}
