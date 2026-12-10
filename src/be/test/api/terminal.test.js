// Pod terminal (FR-30 to FR-34, BR-01 to BR-04)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser, NAPPER, OPERATOR } from '../helpers.js';

let app;
let op;
const KEY = { 'X-Terminal-Key': 'test-terminal-key' };   // set in helpers.js
before(async () => {
  app = await startApp();
  op = browser(app.base);
  await op.signIn(OPERATOR);
});
after(() => app.close());

test('FR-34: hardware key or operator – nobody else', async () => {
  const guest = browser(app.base);
  assert.equal((await guest.get('/api/terminal/pods/401')).status, 401);
  assert.equal((await guest.get('/api/terminal/pods/401', { 'X-Terminal-Key': 'guess' })).status, 401);
  const withKey = await guest.get('/api/terminal/pods/401', KEY);
  assert.equal(withKey.status, 200);
  assert.equal(withKey.data.reminderMinutes, 30);
  const napper = browser(app.base);
  await napper.signIn(NAPPER);
  assert.equal((await napper.post('/api/terminal/pods/401/enter', { napPassCode: 'NP-PAID03' })).status, 403);
});

test('BR-01: the door stays closed for unknown, blocked, in-use NapPasses and busy pods', async () => {
  const enter = (pod, code) => op.post(`/api/terminal/pods/${pod}/enter`, { napPassCode: code });
  assert.equal((await enter(401, 'NP-NOPE99')).data.error, 'nappass_not_found');
  assert.equal((await enter(401, 'NP-DEMO01')).data.error, 'nappass_blocked');      // unpaid stay (BR-03)
  assert.equal((await enter(401, 'NP-GUEST2')).data.error, 'nappass_in_use');      // already inside Brno P3
  assert.equal((await enter(403, 'NP-PAID03')).data.error, 'pod_not_available');   // occupied
  assert.equal((await enter(103, 'NP-PAID03')).data.error, 'pod_not_available');   // cleaning
});

test('one NapPass cannot open two pods at the same moment', async () => {
  const [a, b] = await Promise.all([
    op.post('/api/terminal/pods/401/enter', { napPassCode: 'NP-OPER04' }),
    op.post('/api/terminal/pods/402/enter', { napPassCode: 'NP-OPER04' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const inside = a.status === 200 ? 401 : 402;
  await op.post(`/api/terminal/pods/${inside}/exit`);
  await op.put(`/api/operator/pods/${inside}/state`, { state: 'free' });
});

test('full stay: enter → occupied → leave → unpaid + cleaning → blocked → pay → free again', async () => {
  const enter = await op.post('/api/terminal/pods/404/enter', { napPassCode: 'np-paid03' }, KEY);
  assert.equal(enter.status, 200);
  assert.equal(enter.data.door, 'open');
  assert.equal(enter.data.session.status, 'open');
  assert.equal((await op.get('/api/terminal/pods/404')).data.state, 'occupied');

  const exit = await op.post('/api/terminal/pods/404/exit');
  assert.equal(exit.data.door, 'open');
  assert.equal(exit.data.session.status, 'unpaid');
  assert.equal(exit.data.session.price.units, 1);
  assert.ok([5000, 3000].includes(exit.data.session.price.totalH), 'one unit of the day or night tariff');
  assert.equal((await op.get('/api/terminal/pods/404')).data.state, 'cleaning');      // BR-04

  // BR-03: blocked until paid
  assert.equal((await op.post('/api/terminal/pods/401/enter', { napPassCode: 'NP-PAID03' })).data.error, 'nappass_blocked');
  const guest = browser(app.base);
  const pay = await guest.post(`/api/sessions/${exit.data.session.id}/payment`, { discountCode: 'FIRSTNAP', napPassCode: 'NP-PAID03' });
  assert.equal(pay.data.session.status, 'free');                                       // 50 or 30 − 50 → 0 (BR-12)
  assert.equal((await op.post('/api/terminal/pods/401/enter', { napPassCode: 'NP-PAID03' })).status, 200);

  const log = await op.get('/api/operator/pods/404/door-events');
  assert.deepEqual(log.data.map((e) => e.reason), ['exit', 'entry']);
});

test('BR-02: "leave" always opens the door, even if nobody is inside', async () => {
  const r = await op.post('/api/terminal/pods/501/exit');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { door: 'open', session: null });
});
