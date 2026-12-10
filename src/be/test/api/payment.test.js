// Look up and pay a stay, discount codes, my account (FR-02, FR-03, FR-10 to FR-14, BR-03, BR-09 to BR-13, BR-17)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser, NAPPER, OPERATOR, CARD } from '../helpers.js';

let app;
let b;
let demoSessionId;
before(async () => {
  app = await startApp();
  b = browser(app.base);
});
after(() => app.close());

test('public: locations with free pods and the price list', async () => {
  const locations = await b.get('/api/locations');
  assert.equal(locations.data.length, 5);
  assert.deepEqual(locations.data.map((l) => l.podsFree), [3, 1, 0, 3, 2]);
  const pricing = await b.get('/api/pricing');
  assert.deepEqual(pricing.data.tariffs.map((t) => t.pricePerUnitH), [5000, 3000]);
  assert.equal(pricing.data.maxStayMinutes, 720);
});

test('FR-02: unknown NapPass → 404 (also for strange input)', async () => {
  assert.equal((await b.get('/api/nap-passes/NP-NOPE99/current-session')).data.error, 'nappass_not_found');
  assert.equal((await b.get("/api/nap-passes/'%20OR%201=1/current-session")).status, 404);
});

test('BR-03 / BR-08: NP-DEMO01 is blocked by an unpaid night of 896 CZK', async () => {
  const r = await b.get('/api/nap-passes/np-demo01/current-session');
  assert.equal(r.data.napPass.blocked, true);
  assert.equal(r.data.session.status, 'unpaid');
  assert.equal(r.data.session.price.basePriceH, 136000);
  assert.equal(r.data.session.price.totalH, 89600);
  demoSessionId = r.data.session.id;
});

test('SECURITY: a stay id alone is not enough – the NapPass code must match (always 404)', async () => {
  const stranger = browser(app.base);                        // not signed in
  const preview = (id, body) => stranger.post(`/api/sessions/${id}/price-preview`, body);
  const pay = (id, body) => stranger.post(`/api/sessions/${id}/payment`, body);

  // no code → 404, and the answer must NOT contain the NapPass code
  const noCode = await preview(demoSessionId, {});
  assert.equal(noCode.status, 404);
  assert.deepEqual(noCode.data, { error: 'session_not_found' });
  // wrong code (a real NapPass, but not of this stay) → the same 404
  assert.deepEqual((await preview(demoSessionId, { napPassCode: 'NP-PAID03' })).data, { error: 'session_not_found' });
  // garbage code, unknown id, broken id → the same 404 (nothing can be learned)
  assert.equal((await preview(demoSessionId, { napPassCode: "' OR 1=1" })).status, 404);
  assert.deepEqual((await preview(999999, { napPassCode: 'NP-DEMO01' })).data, { error: 'session_not_found' });
  assert.equal((await preview('abc', { napPassCode: 'NP-DEMO01' })).status, 404);
  // guessing ids 1, 2, 3 … without codes reveals nothing
  for (let id = 1; id <= 5; id++) assert.equal((await preview(id, {})).status, 404);
  // paying needs the code too
  assert.deepEqual((await pay(demoSessionId, { card: CARD })).data, { error: 'session_not_found' });
  assert.deepEqual((await pay(demoSessionId, { card: CARD, napPassCode: 'NP-PAID03' })).data, { error: 'session_not_found' });

  // right code (also in lower case) → works
  const ok = await preview(demoSessionId, { napPassCode: 'np-demo01' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.price.totalH, 89600);
});

test('a stay that is still running shows the price so far', async () => {
  const r = await b.get('/api/nap-passes/NP-GUEST2/current-session');
  assert.equal(r.data.session.status, 'open');
  assert.equal(r.data.napPass.blocked, false);
  assert.ok(r.data.session.price.totalH > 0);
});

test('BR-09/10/17: discount codes are checked', async () => {
  const preview = (code) => b.post(`/api/sessions/${demoSessionId}/price-preview`, { discountCode: code, napPassCode: 'NP-DEMO01' });
  assert.equal((await preview('STUDENT20')).data.price.totalH, 71700);     // Tereza is a student
  assert.equal((await preview('welcome10')).data.price.totalH, 80600);     // assigned to Tereza
  assert.equal((await preview('FIRSTNAP')).data.price.totalH, 84600);
  assert.equal((await preview('LETO2025')).data.error, 'discount_expired');
  assert.equal((await preview('NOPE')).data.error, 'discount_not_found');
});

test('a stay that is already paid cannot be paid again', async () => {
  const guest = await b.get('/api/nap-passes/NP-PAID03/current-session');
  assert.equal(guest.data.session.status, 'paid');
  assert.equal((await b.post(`/api/sessions/${guest.data.session.id}/price-preview`, { napPassCode: 'NP-PAID03' })).data.error, 'session_not_payable');
});

test('BR-13: card format is checked', async () => {
  const pay = (card) => b.post(`/api/sessions/${demoSessionId}/payment`, { card, napPassCode: 'NP-DEMO01' });
  assert.equal((await pay({ ...CARD, number: '4111' })).data.error, 'card_number_invalid');
  assert.equal((await pay({ ...CARD, expiry: '13/30' })).data.error, 'card_expiry_invalid');
  assert.equal((await pay({ ...CARD, expiry: '01/24' })).data.error, 'card_expired');
  assert.equal((await pay({ ...CARD, cvc: '12' })).data.error, 'card_cvc_invalid');
});

test('FR-03: a stay can be paid only ONCE, even with two payments at the same moment', async () => {
  const pay = () => b.post(`/api/sessions/${demoSessionId}/payment`, { discountCode: 'STUDENT20', card: CARD, napPassCode: 'NP-DEMO01' });
  const results = await Promise.all([pay(), pay(), pay()]);
  const ok = results.filter((r) => r.status === 200);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].data.session.price.totalH, 71700);
  assert.equal(ok[0].data.napPassUnblocked, true);
  assert.ok(results.filter((r) => r.status !== 200).every((r) => r.data.error === 'session_not_payable'));

  const { rows } = await app.sql('SELECT card_last4, amount_h FROM payments p JOIN sessions s ON s.id = p.session_id WHERE s.id = $1', [demoSessionId]);
  assert.deepEqual(rows, [{ card_last4: '1111', amount_h: 71700 }], 'one payment, only the last 4 digits stored');
  assert.equal((await b.get('/api/nap-passes/NP-DEMO01/current-session')).data.napPass.blocked, false);
});

test('FR-10 to FR-14: my account and ISIC', async () => {
  assert.equal((await b.get('/api/me/account')).status, 401);
  const tereza = browser(app.base);
  await tereza.signIn(NAPPER);
  const acc = await tereza.get('/api/me/account');
  assert.equal(acc.data.napPass.code, 'NP-DEMO01');
  assert.deepEqual(acc.data.discounts.map((d) => d.code), ['STUDENT20', 'FIRSTNAP', 'WELCOME10']);
  assert.equal(acc.data.sessions.length, 3);

  assert.equal((await tereza.put('/api/me/isic', { isic: '123' })).data.error, 'isic_invalid');
  await tereza.del('/api/me/isic');
  const noStudent = await tereza.get('/api/me/account');
  assert.equal(noStudent.data.user.isStudent, false);
  assert.ok(!noStudent.data.discounts.some((d) => d.code === 'STUDENT20'));
  assert.equal((await tereza.put('/api/me/isic', { isic: 's 420 123 456 789 a' })).status, 200);

  const martina = browser(app.base);
  await martina.signIn(OPERATOR);
  assert.equal((await martina.put('/api/me/isic', { isic: 'S420123456789A' })).data.error, 'isic_taken');
});
