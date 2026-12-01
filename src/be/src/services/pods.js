// Pods for the operator dashboard (FR-23 to FR-26) and the pod terminal (FR-30 to FR-33).
import { withTransaction } from '../db.js';
import { calculatePrice } from '../lib/pricing.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as locations from '../repositories/locations.js';
import * as sessions from '../repositories/sessions.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as reservationRepo from '../repositories/reservations.js';
import { present, withDeposit } from './sessions.js';
import { getPricing } from './pricing.js';
import * as reservations from './reservations.js';

/** A pod as the API sends it (see Pod in docs/openapi.yaml) */
function podView(pod, openSession, pricing, reserved = false) {
  return {
    id: pod.id,
    label: pod.label,
    state: pod.state,
    door: pod.door,
    reserved,              // free, but held for a reservation right now (BR-20)
    stateChangedAt: pod.state_changed_at.toISOString(),
    locationId: pod.location_id,
    locationName: pod.location_name,
    session: openSession ? present(openSession, pricing) : null,
  };
}

/** Which free pods are shown as "reserved": the first N free pods of a location, N = reservations held now */
function reservedPodIds(pods, held) {
  const ids = new Set();
  const perLocation = new Map();
  for (const p of pods) {
    if (p.state !== 'free') continue;
    const used = perLocation.get(p.location_id) ?? 0;
    if (used < (held.get(p.location_id) ?? 0)) {
      ids.add(p.id);
      perLocation.set(p.location_id, used + 1);
    }
  }
  return ids;
}

/** Locations for the home page: pods held for reservations are not "free" for walk-ins */
export async function publicLocations() {
  await reservations.expireOld();
  const [list, held] = await Promise.all([locations.listWithFreeCounts(), reservations.heldNow()]);
  return list.map((l) => ({ ...l, podsFree: Math.max(0, l.podsFree - (held.get(l.id) ?? 0)) }));
}

async function loadPod(rawId, db, options) {
  const pod = await locations.findPod(validate.id(rawId, 'pod_not_found'), db, options);
  if (!pod) throw notFound('pod_not_found');
  return pod;
}

async function onePodView(podId, db) {
  const [pod, open, pricing] = await Promise.all([
    locations.findPod(podId, db), sessions.findOpenByPod(podId, db), getPricing(db),
  ]);
  return podView(pod, open, pricing);
}

// ---------------------------------------------------------------------------
// Operator
// ---------------------------------------------------------------------------

/** FR-23: all locations with their pods and running stays (overstay is calculated – ADR-10) */
export async function getPodMap() {
  await reservations.expireOld();
  const [locs, pods, open, pricing, held] = await Promise.all([
    locations.listLocations(), locations.listPods(), sessions.listOpen(), getPricing(), reservations.heldNow(),
  ]);
  const openByPod = new Map(open.map((s) => [s.pod_id, s]));
  const reserved = reservedPodIds(pods, held);
  return {
    maxStayMinutes: pricing.maxStayMinutes,
    locations: locs.map((l) => ({
      id: l.id, name: l.name, city: l.city,
      reservationsHeld: held.get(l.id) ?? 0,
      pods: pods.filter((p) => p.location_id === l.id)
        .map((p) => podView(p, openByPod.get(p.id), pricing, reserved.has(p.id))),
    })),
  };
}

/** What the operator may change by hand (BR-04, BR-05). "occupied" only comes from the terminal. */
const OPERATOR_TRANSITIONS = {
  cleaning: ['free', 'out_of_order'],
  free: ['out_of_order'],
  out_of_order: ['free'],
};

export async function setPodState(rawId, state) {
  return withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });     // lock: nobody can enter meanwhile
    if (pod.state === 'occupied') throw conflict('pod_occupied');
    if (!OPERATOR_TRANSITIONS[pod.state]?.includes(state)) throw conflict('invalid_transition');
    await locations.setPodState(pod.id, state, db);
    return onePodView(pod.id, db);
  });
}

/** FR-24: open / close the door by hand. Every action is logged with the operator. */
export async function doorAction(rawId, action, operator) {
  if (!['open', 'close'].includes(action)) throw badRequest('invalid_action');
  return withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });
    await locations.setDoor(pod.id, action === 'open' ? 'open' : 'closed', db);
    await locations.addDoorEvent({ podId: pod.id, action, reason: 'manual', operatorId: operator?.id }, db);
    return onePodView(pod.id, db);
  });
}

export async function getDoorEvents(rawId) {
  const pod = await loadPod(rawId);
  const events = await locations.listDoorEvents(pod.id);
  return events.map((e) => ({
    id: e.id, podId: e.pod_id, action: e.action, reason: e.reason, by: e.by, at: e.created_at.toISOString(),
  }));
}

// ---------------------------------------------------------------------------
// Pod terminal
// ---------------------------------------------------------------------------

export async function getTerminalPod(rawId) {
  const pod = await loadPod(rawId);
  const pricing = await getPricing();
  return {
    ...podView(pod, await sessions.findOpenByPod(pod.id), pricing),
    maxStayMinutes: pricing.maxStayMinutes,
    reminderMinutes: pricing.reminderMinutes,
  };
}

/**
 * FR-31 + BR-01: the door opens only if the pod is free, the NapPass is not blocked and not in use.
 * Reservations (FR-42): the holder may open any free pod of the location in the hold window;
 * walk-ins may not take pods that are needed for reservations (BR-21).
 */
export async function enter(rawId, rawCode) {
  const result = await withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });
    const code = validate.napPassCode(rawCode);
    const napPass = validate.NAPPASS_RE.test(code) ? await napPasses.findByCode(code, db) : null;
    if (!napPass) throw notFound('nappass_not_found');
    if (await sessions.hasUnpaid(napPass.id, db)) throw conflict('nappass_blocked');   // BR-03
    if (await sessions.hasOpen(napPass.id, db)) throw conflict('nappass_in_use');

    await reservations.expireOld(db);
    const reservation = await reservationRepo.findUsable(napPass.id, pod.location_id,
      reservations.HOLD_BEFORE_MIN, reservations.HOLD_AFTER_MIN, db);
    const { free } = await reservationRepo.podCounts(pod.location_id, db);

    if (pod.state !== 'free') {
      // BR-25: the holder came, but there is no free pod at all → reservation failed, deposit back
      if (reservation && free === 0) {
        await reservationRepo.close(reservation.id, { status: 'failed', refunded: true }, db);
        return { error: 'reservation_failed' };       // saved first (commit), the error is sent after
      }
      throw conflict('pod_not_available');
    }
    if (!reservation) {
      const held = (await reservations.heldNow(db)).get(pod.location_id) ?? 0;
      if (free <= held) throw conflict('pod_reserved');                               // BR-21
    }

    const sessionId = await sessions.start({
      napPassId: napPass.id, podId: pod.id,
      reservationId: reservation?.id ?? null, depositH: reservation?.deposit_h ?? 0,
    }, db);
    if (reservation) await reservationRepo.close(reservation.id, { status: 'used', sessionId }, db);
    await locations.setPodState(pod.id, 'occupied', db);
    await locations.addDoorEvent({ podId: pod.id, action: 'open', reason: 'entry' }, db);
    return { door: 'open', session: present(await sessions.findById(sessionId, db), await getPricing(db)) };
  });
  if (result.error) throw conflict(result.error);
  return result;
}

/** FR-32: "Leave pod" – the door ALWAYS opens (BR-02). The stay ends, the price is saved, pod → cleaning (BR-04). */
export async function exit(rawId) {
  return withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });
    await locations.addDoorEvent({ podId: pod.id, action: 'open', reason: 'exit' }, db);   // always
    const open = await sessions.findOpenByPod(pod.id, db);
    if (!open) return { door: 'open', session: null };

    const pricing = await getPricing(db);
    // BR-19: the reservation deposit is deducted from what is left to pay
    const price = withDeposit(calculatePrice({ start: open.started_at, end: new Date(), pricing }), open.deposit_h);
    await sessions.finish(open.id, price, db);
    await locations.setPodState(pod.id, 'cleaning', db);
    return { door: 'open', session: present(await sessions.findById(open.id, db), pricing) };
  });
}
