// Reservations with a deposit – bonus FR-40 to FR-43, rules BR-18 to BR-25.
// Time-dependent cases ("the reservation starts now", "nobody came") move starts_at in the TEST database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser, NAPPER, OPERATOR, CARD } from '../helpers.js';

let app;
let op;
const BRNO = 4;
const PRAHA = 3;
const DEPOSIT = 10000;   // 100 Kč (BR-19)
before(async () => {
  app = await startApp();
  op = browser(app.base);
  await op.signIn(OPERATOR);
});
after(() => app.close());

/** A new signed-in napper with a NapPass (not blocked) */
let n = 0;
async function newNapper() {
  const b = browser(app.base);
  n += 1;
  const phone = `+42079${String(Date.now()).slice(-5)}${n}`.slice(0, 13);
  const sms = await b.post('/api/nap-passes/phone-code', { phone });
  const r = await b.post('/api/auth/sign-up', {
    name: `Tester ${n}`, email: `res${n}.${Date.now()}@example.cz`, password: 'dlouheheslo', phone, code: sms.data.demoCode,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  b.napPass = (await b.get('/api/me/account')).data.napPass.code;
  return b;
}

/** The next 15-minute step at least `minutes` from now */
const slot = (minutes) => new Date(Math.ceil((Date.now() + minutes * 60_000) / 900_000) * 900_000).toISOString();
const reserve = (b, locationId, startsAt, card = CARD) => b.post('/api/me/reservations', { locationId, startsAt, card });
const moveStart = (id, sqlTime) => app.sql(`UPDATE reservations SET starts_at = ${sqlTime} WHERE id = $1`, [id]);

test('BR-18: account required; blocked NapPass cannot reserve', async () => {
  assert.equal((await browser(app.base).post('/api/me/reservations', {})).status, 401);
  const tereza = browser(app.base);
  await tereza.signIn(NAPPER);                       // has an unpaid night → blocked
  assert.equal((await reserve(tereza, BRNO, slot(120))).data.error, 'nappass_blocked');
});

test('FR-40: start time must be a 15-minute step, 15 min to 24 h ahead', async () => {
  const b = await newNapper();
  const odd = new Date(Date.parse(slot(120)) + 7 * 60_000).toISOString();
  assert.equal((await reserve(b, BRNO, odd)).data.error, 'reservation_time_invalid');
  assert.equal((await reserve(b, BRNO, slot(-60))).data.error, 'reservation_time_invalid');
  assert.equal((await reserve(b, BRNO, slot(25 * 60))).data.error, 'reservation_time_invalid');
  assert.equal((await reserve(b, 99, slot(120))).data.error, 'location_not_found');
  assert.equal((await reserve(b, BRNO, slot(120), { ...CARD, number: '1' })).data.error, 'card_number_invalid');
  assert.equal((await b.get('/api/me/reservations')).data.reservations.length, 0, 'nothing saved after an error');
});

test('FR-40 / BR-19: reserve with a 100 Kč deposit; only one active reservation per NapPass', async () => {
  const b = await newNapper();
  const r = await reserve(b, BRNO, slot(180));
  assert.equal(r.status, 201);
  assert.equal(r.data.depositH, DEPOSIT);
  assert.equal(r.data.status, 'active');
  assert.equal(Date.parse(r.data.holdUntil) - Date.parse(r.data.holdFrom), 25 * 60_000);   // −10 … +15 min
  assert.equal((await reserve(b, PRAHA, slot(240))).data.error, 'reservation_exists');
  const { rows } = await app.sql('SELECT card_last4 FROM reservations WHERE id = $1', [r.data.id]);
  assert.equal(rows[0].card_last4, '1111');
  await b.del(`/api/me/reservations/${r.data.id}`);
});

test('BR-22: at most half of the pods in service can be reserved at the same time', async () => {
  const start = slot(300);                                  // Brno: 4 pods in service → max. 2
  const [a, b, c] = [await newNapper(), await newNapper(), await newNapper()];
  assert.equal((await reserve(a, BRNO, start)).status, 201);
  assert.equal((await reserve(b, BRNO, start)).status, 201);
  assert.equal((await reserve(c, BRNO, start)).data.error, 'reservation_full');
  assert.equal((await reserve(c, BRNO, slot(420))).status, 201, 'a later time is still possible');
  for (const x of [a, b, c]) {
    const list = (await x.get('/api/me/reservations')).data.reservations;
    await x.del(`/api/me/reservations/${list[0].id}`);
  }
});

test('BR-23: free cancellation until 1 h before, later the deposit is kept', async () => {
  const b = await newNapper();
  const early = await reserve(b, BRNO, slot(180));
  const c1 = await b.del(`/api/me/reservations/${early.data.id}`);
  assert.equal(c1.data.refunded, true);
  assert.equal(c1.data.reservation.status, 'cancelled');
  assert.equal((await b.del(`/api/me/reservations/${early.data.id}`)).data.error, 'reservation_not_cancellable');

  const late = await reserve(b, BRNO, slot(30));
  const c2 = await b.del(`/api/me/reservations/${late.data.id}`);
  assert.equal(c2.data.refunded, false);

  const other = await newNapper();
  assert.equal((await other.del(`/api/me/reservations/${late.data.id}`)).data.error, 'reservation_not_found', "not someone else's");
});

test('BR-24: nobody came → no_show, deposit kept', async () => {
  const b = await newNapper();
  const r = await reserve(b, BRNO, slot(60));
  await moveStart(r.data.id, "now() - interval '20 minutes'");
  const list = (await b.get('/api/me/reservations')).data.reservations;
  assert.equal(list[0].status, 'no_show');
  assert.equal(list[0].refunded, false);
  assert.equal((await reserve(b, BRNO, slot(120))).status, 201, 'a new reservation is possible again');
});

test('FR-42 / BR-20 / BR-21: the held pod is kept for the holder, walk-ins are refused', async () => {
  const holder = await newNapper();
  const r = await reserve(holder, BRNO, slot(60));
  await moveStart(r.data.id, 'now()');                      // the reservation starts now
  // Brno has 3 free pods (401, 402, 404) – take 2 out of service, so only 404 is free
  await op.put('/api/operator/pods/401/state', { state: 'out_of_order' });
  await op.put('/api/operator/pods/402/state', { state: 'out_of_order' });

  const map = await op.get('/api/operator/pods');
  const brno = map.data.locations.find((l) => l.id === BRNO);
  assert.equal(brno.reservationsHeld, 1);
  assert.equal(brno.pods.find((p) => p.id === 404).reserved, true);
  const home = await browser(app.base).get('/api/locations');
  assert.equal(home.data.find((l) => l.id === BRNO).podsFree, 0, 'not free for walk-ins');

  const walkIn = await op.post('/api/terminal/pods/404/enter', { napPassCode: 'NP-PAID03' });
  assert.equal(walkIn.data.error, 'pod_reserved');

  const enter = await op.post('/api/terminal/pods/404/enter', { napPassCode: holder.napPass });
  assert.equal(enter.status, 200);
  assert.equal(enter.data.session.reservationId, r.data.id);
  assert.equal(enter.data.session.price.depositH, DEPOSIT);
  assert.equal((await holder.get('/api/me/reservations')).data.reservations[0].status, 'used');

  // BR-19: leave after 59 minutes (4 started units – exactly 60 min + a few ms would already be 5, BR-06)
  await app.sql("UPDATE sessions SET started_at = now() - interval '59 minutes' WHERE id = $1", [enter.data.session.id]);
  const exit = await op.post('/api/terminal/pods/404/exit');
  const p = exit.data.session.price;
  assert.equal(p.units, 4);
  assert.equal(p.depositH, DEPOSIT);
  assert.equal(p.totalH, Math.max(0, p.subtotalH - DEPOSIT));
  assert.equal(exit.data.session.status, p.totalH === 0 ? 'free' : 'unpaid');

  // paying: discount first, then the deposit
  if (p.totalH > 0) {
    const preview = await holder.post(`/api/sessions/${exit.data.session.id}/price-preview`, { discountCode: 'FIRSTNAP', napPassCode: holder.napPass });
    assert.equal(preview.data.price.totalH, Math.max(0, p.subtotalH - 5000 - DEPOSIT));
  }
  for (const id of [401, 402]) await op.put(`/api/operator/pods/${id}/state`, { state: 'free' });
});

test('BR-25: holder arrives but every pod is occupied → failed, deposit refunded', async () => {
  const holder = await newNapper();
  const r = await reserve(holder, PRAHA, slot(60));         // Praha: 5 in service → max. 2, 0 free
  assert.equal(r.status, 201);
  await moveStart(r.data.id, 'now()');
  const enter = await op.post('/api/terminal/pods/301/enter', { napPassCode: holder.napPass });
  assert.equal(enter.data.error, 'reservation_failed');
  const list = (await holder.get('/api/me/reservations')).data.reservations;
  assert.deepEqual([list[0].status, list[0].refunded], ['failed', true]);
});

test('FR-43: operator sees reservations; nappers do not', async () => {
  const list = await op.get('/api/operator/reservations');
  assert.equal(list.status, 200);
  assert.ok(list.data.some((r) => r.napPassCode === 'NP-OPER04' && r.status === 'active'), 'demo reservation');
  const tereza = browser(app.base);
  await tereza.signIn(NAPPER);
  assert.equal((await tereza.get('/api/operator/reservations')).status, 403);
});
