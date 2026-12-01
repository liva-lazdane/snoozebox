// Pods for the operator dashboard (FR-23 to FR-26) and the pod terminal (FR-30 to FR-33).
import { withTransaction } from '../db.js';
import { calculatePrice } from '../lib/pricing.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as locations from '../repositories/locations.js';
import * as sessions from '../repositories/sessions.js';
import * as napPasses from '../repositories/nap-passes.js';
import { present } from './sessions.js';
import { getPricing } from './pricing.js';

/** A pod as the API sends it (see Pod in docs/openapi.yaml) */
function podView(pod, openSession, pricing) {
  return {
    id: pod.id,
    label: pod.label,
    state: pod.state,
    door: pod.door,
    stateChangedAt: pod.state_changed_at.toISOString(),
    locationId: pod.location_id,
    locationName: pod.location_name,
    session: openSession ? present(openSession, pricing) : null,
  };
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
  const [locs, pods, open, pricing] = await Promise.all([
    locations.listLocations(), locations.listPods(), sessions.listOpen(), getPricing(),
  ]);
  const openByPod = new Map(open.map((s) => [s.pod_id, s]));
  return {
    maxStayMinutes: pricing.maxStayMinutes,
    locations: locs.map((l) => ({
      id: l.id, name: l.name, city: l.city,
      pods: pods.filter((p) => p.location_id === l.id).map((p) => podView(p, openByPod.get(p.id), pricing)),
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

/** FR-31 + BR-01: the door opens only if the pod is free, the NapPass is not blocked and not in use */
export async function enter(rawId, rawCode) {
  return withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });
    const code = validate.napPassCode(rawCode);
    const napPass = validate.NAPPASS_RE.test(code) ? await napPasses.findByCode(code, db) : null;
    if (!napPass) throw notFound('nappass_not_found');
    if (pod.state !== 'free') throw conflict('pod_not_available');
    if (await sessions.hasUnpaid(napPass.id, db)) throw conflict('nappass_blocked');   // BR-03
    if (await sessions.hasOpen(napPass.id, db)) throw conflict('nappass_in_use');

    const sessionId = await sessions.start({ napPassId: napPass.id, podId: pod.id }, db);
    await locations.setPodState(pod.id, 'occupied', db);
    await locations.addDoorEvent({ podId: pod.id, action: 'open', reason: 'entry' }, db);
    return { door: 'open', session: present(await sessions.findById(sessionId, db), await getPricing(db)) };
  });
}

/** FR-32: "Leave pod" – the door ALWAYS opens (BR-02). The stay ends, the price is saved, pod → cleaning (BR-04). */
export async function exit(rawId) {
  return withTransaction(async (db) => {
    const pod = await loadPod(rawId, db, { forUpdate: true });
    await locations.addDoorEvent({ podId: pod.id, action: 'open', reason: 'exit' }, db);   // always
    const open = await sessions.findOpenByPod(pod.id, db);
    if (!open) return { door: 'open', session: null };

    const pricing = await getPricing(db);
    const price = calculatePrice({ start: open.started_at, end: new Date(), pricing });
    await sessions.finish(open.id, price, db);
    await locations.setPodState(pod.id, 'cleaning', db);
    return { door: 'open', session: present(await sessions.findById(open.id, db), pricing) };
  });
}
