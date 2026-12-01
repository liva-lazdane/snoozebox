// Operator dashboard (FR-20 to FR-28, BR-04, BR-05, BR-14)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser, NAPPER, OPERATOR } from '../helpers.js';

let app;
let op;
before(async () => {
  app = await startApp();
  op = browser(app.base);
  await op.signIn(OPERATOR);
});
after(() => app.close());

test('only operators: guest 401, napper 403', async () => {
  assert.equal((await browser(app.base).get('/api/operator/pods')).status, 401);
  const napper = browser(app.base);
  await napper.signIn(NAPPER);
  assert.equal((await napper.get('/api/operator/pods')).status, 403);
  assert.equal((await napper.get('/api/operator/discounts')).status, 403);
});

test('FR-23 / BR-14: pod map with states and the overstay', async () => {
  const r = await op.get('/api/operator/pods');
  const pods = r.data.locations.flatMap((l) => l.pods);
  const count = (s) => pods.filter((p) => p.state === s).length;
  assert.deepEqual([count('free'), count('occupied'), count('cleaning'), count('out_of_order')], [9, 9, 4, 2]);
  const over = pods.filter((p) => p.session?.overstay);
  assert.deepEqual(over.map((p) => p.id), [302]);
});

test('BR-04 / BR-05: allowed and refused state changes', async () => {
  const set = (id, state) => op.put(`/api/operator/pods/${id}/state`, { state });
  assert.equal((await set(302, 'free')).data.error, 'pod_occupied');
  assert.equal((await set(401, 'occupied')).data.error, 'invalid_transition');
  assert.equal((await set(103, 'free')).data.state, 'free');                 // cleaned
  assert.equal((await set(103, 'out_of_order')).data.state, 'out_of_order');
  assert.equal((await set(103, 'free')).data.state, 'free');
  assert.equal((await set(999, 'free')).status, 404);
});

test('FR-24: manual door actions are logged with the operator', async () => {
  assert.equal((await op.post('/api/operator/pods/101/door', { action: 'open' })).data.door, 'open');
  assert.equal((await op.post('/api/operator/pods/101/door', { action: 'smash' })).status, 400);
  const log = await op.get('/api/operator/pods/101/door-events');
  assert.equal(log.data[0].reason, 'manual');
  assert.equal(log.data[0].by, 'Martina Dvořáková');
});

test('FR-22: all stays with filters', async () => {
  assert.equal((await op.get('/api/operator/sessions')).data.length, 13);
  const unpaid = await op.get('/api/operator/sessions?status=unpaid');
  assert.deepEqual(unpaid.data.map((s) => s.napPassCode), ['NP-DEMO01']);
  assert.equal((await op.get('/api/operator/sessions?locationId=3')).data.length, 5);
  assert.equal((await op.get('/api/operator/sessions?status=hacked')).status, 400);
});

test('FR-20: every quarter hour needs exactly one active tariff', async () => {
  const tariffs = (await op.get('/api/operator/tariffs')).data;
  assert.equal((await op.put('/api/operator/tariffs', tariffs.map((t, i) => ({ ...t, active: i === 0 })))).data.error, 'tariffs_gap');
  assert.equal((await op.put('/api/operator/tariffs', [...tariffs, { name: 'x', pricePerUnitH: 100, startsAt: '10:00', endsAt: '11:00' }])).data.error, 'tariffs_overlap');
  const saved = await op.put('/api/operator/tariffs', tariffs.map((t) => (t.name === 'day' ? { ...t, pricePerUnitH: 5500 } : t)));
  assert.equal(saved.status, 200);
  const publicPrices = await browser(app.base).get('/api/pricing');
  assert.equal(publicPrices.data.tariffs.find((t) => t.name === 'day').pricePerUnitH, 5500);
});

test('FR-27: long-stay steps and max stay are validated', async () => {
  const save = (body) => op.put('/api/operator/settings', body);
  assert.equal((await save({ longStaySteps: [{ fromMinute: 60, percentOff: 10 }], maxStayMinutes: 720 })).data.error, 'steps_must_start_at_zero');
  assert.equal((await save({ longStaySteps: [{ fromMinute: 0, percentOff: 95 }], maxStayMinutes: 720 })).data.error, 'steps_percent_invalid');
  assert.equal((await save({ longStaySteps: [{ fromMinute: 0, percentOff: 0 }], maxStayMinutes: 5 })).data.error, 'max_stay_invalid');
  const ok = await save({ longStaySteps: [{ fromMinute: 0, percentOff: 0 }, { fromMinute: 120, percentOff: 30 }], maxStayMinutes: 600 });
  assert.equal(ok.data.maxStayMinutes, 600);
});

test('FR-21: discount codes – create, rules, rename, delete', async () => {
  const create = (body) => op.post('/api/operator/discounts', body);
  assert.equal((await create({ code: 'student20', type: 'percent', value: 10, audience: 'public' })).data.error, 'discount_code_taken');
  assert.equal((await create({ code: 'NOC15', type: 'percent', value: 150, audience: 'public' })).data.error, 'discount_value_invalid');
  assert.equal((await create({ code: 'NOC15', type: 'percent', value: 15, audience: 'assigned', assignedEmails: ['nobody@x.cz'] })).data.error, 'discount_emails_invalid');
  const made = await create({ code: 'noc15', type: 'percent', value: 15, audience: 'assigned', assignedEmails: [NAPPER], validUntil: '2027-03-31' });
  assert.equal(made.status, 201);
  assert.deepEqual([made.data.code, made.data.assignedEmails, made.data.validUntil], ['NOC15', [NAPPER], '2027-03-31']);
  assert.equal((await op.put('/api/operator/discounts/NOC15', { code: 'FIRSTNAP', type: 'percent', value: 15, audience: 'public' })).data.error, 'discount_code_taken');
  assert.equal((await op.put('/api/operator/discounts/NOC15', { code: 'NOC20', type: 'fixed', value: 2000, audience: 'public' })).data.code, 'NOC20');
  assert.equal((await op.del('/api/operator/discounts/NOC20')).status, 200);
  assert.equal((await op.del('/api/operator/discounts/NOC20')).status, 404);
});

test('FR-28: students list and removing a status', async () => {
  const list = await op.get('/api/operator/students');
  assert.deepEqual(list.data.map((s) => s.email), [NAPPER]);
  assert.equal((await op.del('/api/operator/students/9999')).status, 404);
  assert.equal((await op.del(`/api/operator/students/${list.data[0].id}`)).status, 200);
  assert.equal((await op.get('/api/operator/students')).data.length, 0);
});
