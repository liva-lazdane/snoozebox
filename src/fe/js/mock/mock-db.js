// The mock "database": one object saved in localStorage.
// Everything the operator changes (pods, prices, discounts, payments…) is stored here,
// so all pages show the same state – like a real database would.
import { locations, pricing, discounts, demoNapPasses, demoSessions } from './mock-data.js';
import { storage } from '../utils.js';

const KEY = 'mock.db';
const VERSION = 3;   // change this when the structure changes → old browser data is replaced
const MIN = 60_000;

/** Build fresh demo data. Times are relative to "now", then stored as fixed timestamps. */
function initialDb() {
  const now = Date.now();
  const sessions = demoSessions().map((s) => ({
    ...s,
    startedAt: new Date(s.startedAt).toISOString(),
    endedAt: s.endedAt ? new Date(s.endedAt).toISOString() : null,
    paidAt: s.paidAt ? new Date(s.paidAt).toISOString() : null,
  }));
  const napPasses = demoNapPasses.map((np) => ({ ...np }));
  const pods = [];
  let nextId = 200;
  // How long the people in occupied pods have been inside (minutes) – one is an overstay (> 12 h)
  const insideFor = [35, 95, 210, 15, 480, 140, 55];
  let k = 0;

  for (const loc of locations) {
    loc.pods.forEach((state, i) => {
      const label = `P${i + 1}`;
      const pod = {
        id: loc.id * 100 + i + 1, locationId: loc.id, label, state, door: 'closed',
        stateChangedAt: new Date(now - (12 + i * 9) * MIN).toISOString(),
      };
      if (state === 'occupied') {
        const guest = sessions.find((s) => s.status === 'open' && s.location === loc.name && s.pod === label);
        if (guest) {
          guest.podId = pod.id;
          pod.stateChangedAt = guest.startedAt;
        } else {
          const minutes = loc.id === 3 && label === 'P2' ? 740 : insideFor[k++ % insideFor.length];
          const code = `NP-G${String(nextId).padStart(5, '0')}`;
          napPasses.push({ code, phone: `+42060000${nextId}`, userId: null });
          const startedAt = new Date(now - minutes * MIN).toISOString();
          sessions.push({ id: nextId++, napPassCode: code, podId: pod.id, location: loc.name, pod: label,
            startedAt, endedAt: null, status: 'open' });
          pod.stateChangedAt = startedAt;
        }
      }
      pods.push(pod);
    });
  }
  // finished demo stays also get their pod id
  for (const s of sessions) {
    if (!s.podId) {
      const loc = locations.find((l) => l.name === s.location);
      s.podId = loc.id * 100 + Number(s.pod.slice(1));
    }
  }

  return {
    version: VERSION,
    nextId: 1000,
    pods,
    sessions,
    napPasses,
    pricing: structuredClone(pricing),
    discounts: structuredClone(discounts),
    usedOnce: {},          // NapPass code → discount codes used once (FIRSTNAP)
    doorEvents: [],
  };
}

let cache = null;

/** Read the database (creates demo data the first time). */
export function db() {
  if (!cache) {
    cache = storage.get(KEY);
    if (!cache || cache.version !== VERSION) {
      cache = initialDb();
      storage.set(KEY, cache);
    }
  }
  return cache;
}

/** Save after changes. */
export function saveDb() {
  storage.set(KEY, cache);
}

/** Back to the original demo data. */
export function resetDb() {
  cache = initialDb();
  storage.set(KEY, cache);
}

export function nextId() {
  const d = db();
  d.nextId += 1;
  return d.nextId;
}
