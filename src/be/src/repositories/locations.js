// SQL for locations and pods.
import { pool } from '../db.js';

/** Locations with the number of pods and free pods (FR-04) */
export async function listWithFreeCounts(db = pool) {
  const { rows } = await db.query(`
    SELECT l.id, l.name, l.city,
           count(p.id)::int AS pods_total,
           count(p.id) FILTER (WHERE p.state = 'free')::int AS pods_free
    FROM locations l LEFT JOIN pods p ON p.location_id = l.id
    GROUP BY l.id ORDER BY l.sort_order, l.id`);
  return rows.map((r) => ({ id: r.id, name: r.name, city: r.city, podsTotal: r.pods_total, podsFree: r.pods_free }));
}

export async function listLocations(db = pool) {
  const { rows } = await db.query('SELECT id, name, city FROM locations ORDER BY sort_order, id');
  return rows;
}

const POD_COLUMNS = `p.id, p.label, p.state, p.door, p.state_changed_at, p.location_id, l.name AS location_name`;

export async function listPods(db = pool) {
  const { rows } = await db.query(
    `SELECT ${POD_COLUMNS} FROM pods p JOIN locations l ON l.id = p.location_id ORDER BY l.sort_order, p.id`);
  return rows;
}

/** One pod. forUpdate = lock the row until the transaction ends (no two changes at the same time) */
export async function findPod(id, db = pool, { forUpdate = false } = {}) {
  const { rows } = await db.query(
    `SELECT ${POD_COLUMNS} FROM pods p JOIN locations l ON l.id = p.location_id WHERE p.id = $1
     ${forUpdate ? 'FOR UPDATE OF p' : ''}`, [id]);
  return rows[0] ?? null;
}

export async function setPodState(id, state, db = pool) {
  await db.query('UPDATE pods SET state = $2, state_changed_at = now() WHERE id = $1', [id, state]);
}

export async function setDoor(id, door, db = pool) {
  await db.query('UPDATE pods SET door = $2 WHERE id = $1', [id, door]);
}

export async function addDoorEvent({ podId, action, reason, operatorId = null }, db = pool) {
  await db.query(
    'INSERT INTO door_events (pod_id, action, reason, operator_id) VALUES ($1, $2, $3, $4)',
    [podId, action, reason, operatorId]);
}

export async function listDoorEvents(podId, limit = 6, db = pool) {
  const { rows } = await db.query(`
    SELECT e.id, e.pod_id, e.action, e.reason, u.name AS by, e.created_at
    FROM door_events e LEFT JOIN users u ON u.id = e.operator_id
    WHERE e.pod_id = $1 ORDER BY e.created_at DESC, e.id DESC LIMIT $2`, [podId, limit]);
  return rows;
}
