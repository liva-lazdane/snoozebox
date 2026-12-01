// Reservations with a deposit (bonus FR-40 to FR-43, rules BR-18 to BR-25).
import { withTransaction, pool } from '../db.js';
import { checkCard } from '../lib/card.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as repo from '../repositories/reservations.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as sessions from '../repositories/sessions.js';
import * as pricingRepo from '../repositories/pricing.js';

export const HOLD_BEFORE_MIN = 10;        // BR-20: held from 10 min before …
export const HOLD_AFTER_MIN = 15;         // … until 15 min after the start
export const FREE_CANCEL_MIN = 60;        // BR-23: free cancellation until 1 h before
const MIN_AHEAD_MIN = 15;                 // FR-40: 15 min …
const MAX_AHEAD_MIN = 24 * 60;            // … to 24 h ahead
const MIN = 60_000;

export async function depositH(db = pool) {
  return (await pricingRepo.getSettings(db)).reservation_deposit_h ?? 10000;   // BR-19: 100 Kč
}

/** BR-24: called before reading reservations, so no background timer is needed (like ADR-10) */
export const expireOld = (db = pool) => repo.expireOld(HOLD_AFTER_MIN, db);

/** How many reservations are in their hold window right now, per location */
export const heldNow = (db = pool) => repo.heldNow(HOLD_BEFORE_MIN, HOLD_AFTER_MIN, db);

/** A reservation as the API sends it */
export function present(r) {
  const start = r.starts_at.getTime();
  const freeCancelUntil = new Date(start - FREE_CANCEL_MIN * MIN);
  return {
    id: r.id,
    napPassCode: r.nap_pass_code,
    userName: r.user_name ?? null,
    locationId: r.location_id,
    locationName: r.location_name,
    startsAt: r.starts_at.toISOString(),
    holdFrom: new Date(start - HOLD_BEFORE_MIN * MIN).toISOString(),
    holdUntil: new Date(start + HOLD_AFTER_MIN * MIN).toISOString(),
    freeCancelUntil: freeCancelUntil.toISOString(),
    depositH: r.deposit_h,
    status: r.status,
    refunded: r.refunded,
    sessionId: r.session_id,
  };
}

async function myNapPass(user, db) {
  const napPass = await napPasses.findByUserId(user.id, db);
  if (!napPass) throw conflict('no_nap_pass');
  return napPass;
}

/** FR-41: my reservations + the current deposit */
export async function listMine(user) {
  await expireOld();
  const napPass = await myNapPass(user);
  return {
    depositH: await depositH(),
    holdBeforeMinutes: HOLD_BEFORE_MIN,
    holdAfterMinutes: HOLD_AFTER_MIN,
    freeCancelMinutes: FREE_CANCEL_MIN,
    reservations: (await repo.listByNapPass(napPass.id)).map(present),
  };
}

/** Start time: a 15-minute step, 15 min to 24 h from now */
function parseStart(value) {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime()) || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0
      || date.getUTCMinutes() % 15 !== 0) {
    throw badRequest('reservation_time_invalid');
  }
  const ahead = (date - Date.now()) / MIN;
  if (ahead < MIN_AHEAD_MIN || ahead > MAX_AHEAD_MIN) throw badRequest('reservation_time_invalid');
  return date;
}

/** FR-40: reserve + pay the deposit (BR-18, BR-19, BR-22) */
export async function create(user, body) {
  const locationId = validate.id(body?.locationId, 'location_not_found');
  const startsAt = parseStart(body?.startsAt);
  const result = await withTransaction(async (db) => {
    await expireOld(db);
    const napPass = await myNapPass(user, db);
    if (!(await repo.lockLocation(locationId, db))) throw notFound('location_not_found');
    if (await sessions.hasUnpaid(napPass.id, db)) throw conflict('nappass_blocked');      // BR-18 / BR-03
    if (await repo.hasActive(napPass.id, db)) throw conflict('reservation_exists');       // BR-18
    const { in_service: inService } = await repo.podCounts(locationId, db);
    const overlapping = await repo.countOverlapping(locationId, startsAt, HOLD_BEFORE_MIN + HOLD_AFTER_MIN, db);
    if (overlapping >= Math.floor(inService / 2)) throw conflict('reservation_full');      // BR-22
    const cardLast4 = checkCard(body?.card);                                               // BR-19
    const id = await repo.create({ napPassId: napPass.id, locationId, startsAt, depositH: await depositH(db), cardLast4 }, db);
    return repo.findById(id, db);
  });
  return present(result);
}

/** FR-41 / BR-23: cancel – refund only if at least 1 h before the start */
export async function cancel(user, rawId) {
  const id = validate.id(rawId, 'reservation_not_found');
  return withTransaction(async (db) => {
    await expireOld(db);
    const napPass = await myNapPass(user, db);
    const r = await repo.findById(id, db, { forUpdate: true });
    if (!r || r.nap_pass_id !== napPass.id) throw notFound('reservation_not_found');   // never someone else's
    if (r.status !== 'active') throw conflict('reservation_not_cancellable');
    const refunded = Date.now() <= r.starts_at.getTime() - FREE_CANCEL_MIN * MIN;
    await repo.close(r.id, { status: 'cancelled', refunded }, db);
    return { reservation: present(await repo.findById(r.id, db)), refunded };
  });
}

/** FR-43: for the dashboard */
export async function listForOperator() {
  await expireOld();
  return (await repo.listForOperator()).map(present);
}
