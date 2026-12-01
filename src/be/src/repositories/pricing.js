// SQL for tariffs, long-stay steps and settings (BR-06 to BR-08, BR-14).
import { pool } from '../db.js';

const toTariff = (r) => ({
  id: r.id,
  name: r.name,
  pricePerUnitH: r.price_per_unit_h,
  startsAt: r.starts_at.slice(0, 5),     // PostgreSQL TIME "06:00:00" → "06:00"
  endsAt: r.ends_at.slice(0, 5),
  active: r.active,
});

export async function listTariffs({ activeOnly = false } = {}, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, price_per_unit_h, starts_at::text, ends_at::text, active FROM tariffs
     ${activeOnly ? 'WHERE active' : ''} ORDER BY starts_at, id`);
  return rows.map(toTariff);
}

export async function replaceTariffs(list, db) {
  await db.query('DELETE FROM tariffs');
  for (const t of list) {
    await db.query(
      'INSERT INTO tariffs (name, price_per_unit_h, starts_at, ends_at, active) VALUES ($1, $2, $3, $4, $5)',
      [t.name, t.pricePerUnitH, t.startsAt, t.endsAt, t.active]);
  }
}

export async function listLongStaySteps(db = pool) {
  const { rows } = await db.query('SELECT from_minute, percent_off FROM long_stay_steps ORDER BY from_minute');
  return rows.map((r) => ({ fromMinute: r.from_minute, percentOff: r.percent_off }));
}

export async function replaceLongStaySteps(steps, db) {
  await db.query('DELETE FROM long_stay_steps');
  for (const s of steps) {
    await db.query('INSERT INTO long_stay_steps (from_minute, percent_off) VALUES ($1, $2)', [s.fromMinute, s.percentOff]);
  }
}

/** All settings as numbers, e.g. { unit_minutes: 15, max_stay_minutes: 720, reminder_minutes: 30 } */
export async function getSettings(db = pool) {
  const { rows } = await db.query('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
}

export async function setSetting(key, value, db = pool) {
  await db.query(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, String(value)]);
}
