// Price calculation (BR-06 to BR-12) – examples from docs/01_requirements.md §8.
// Also checks that the backend and the frontend use EXACTLY the same price code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculatePrice, applyDiscount, countUnits } from '../../src/lib/pricing.js';

const pricing = {
  unitMinutes: 15,
  tariffs: [
    { name: 'day', pricePerUnitH: 5000, startsAt: '06:00', endsAt: '22:00' },
    { name: 'night', pricePerUnitH: 3000, startsAt: '22:00', endsAt: '06:00' },
  ],
  longStaySteps: [
    { fromMinute: 0, percentOff: 0 },
    { fromMinute: 120, percentOff: 30 },
    { fromMinute: 360, percentOff: 50 },
  ],
};
const prague = (day, hhmm) => new Date(`2026-11-${day}T${hhmm}:00+01:00`);   // winter time
const STUDENT20 = { type: 'percent', value: 20 };
const FIRSTNAP = { type: 'fixed', value: 5000 };

test('frontend and backend price code are identical', () => {
  const be = readFileSync(new URL('../../src/lib/pricing.js', import.meta.url), 'utf8');
  const fe = readFileSync(new URL('../../../fe/js/pricing.js', import.meta.url), 'utf8');
  // compare line by line, so line endings (Windows / Linux) do not matter
  assert.deepEqual(be.split(/\r?\n/), fe.split(/\r?\n/),
    'src/be/src/lib/pricing.js must be a copy of src/fe/js/pricing.js – copy the frontend file over the backend file');
});

test('BR-06: started 15 minutes, minimum 1 unit', () => {
  assert.equal(countUnits(prague(20, '14:00'), prague(20, '14:00')), 1);
  assert.equal(countUnits(prague(20, '14:00'), prague(20, '14:15')), 1);
  assert.equal(countUnits(prague(20, '14:00'), new Date(prague(20, '14:15').getTime() + 1000)), 2);
});

test('40 min in the day = 150 CZK, with STUDENT20 = 120 CZK', () => {
  assert.equal(calculatePrice({ start: prague(20, '14:00'), end: prague(20, '14:40'), pricing }).totalH, 15000);
  assert.equal(calculatePrice({ start: prague(20, '14:00'), end: prague(20, '14:40'), pricing, discount: STUDENT20 }).totalH, 12000);
});

test('BR-07: 21:50 → 22:20 = 50 (day) + 30 (night) = 80 CZK', () => {
  assert.equal(calculatePrice({ start: prague(20, '21:50'), end: prague(20, '22:20'), pricing }).totalH, 8000);
});

test('BR-08: night 22:00 → 08:00 = 896 CZK instead of 1 360 CZK', () => {
  const p = calculatePrice({ start: prague(20, '22:00'), end: prague(21, '08:00'), pricing });
  assert.deepEqual(p, { units: 40, basePriceH: 136000, longStayOffH: 46400, subtotalH: 89600, discountOffH: 0, totalH: 89600 });
});

test('BR-09/11: discount on a saved subtotal, rounded to whole CZK, never below 0', () => {
  assert.deepEqual(applyDiscount(89600, STUDENT20), { discountOffH: 17900, totalH: 71700 });
  assert.deepEqual(applyDiscount(3000, FIRSTNAP), { discountOffH: 3000, totalH: 0 });
  assert.deepEqual(applyDiscount(15000, null), { discountOffH: 0, totalH: 15000 });
});

test('summer time: tariffs follow Prague local time', () => {
  // 21:50 → 22:20 in July (UTC+2) is still 50 + 30
  const p = calculatePrice({ start: new Date('2026-07-10T21:50:00+02:00'), end: new Date('2026-07-10T22:20:00+02:00'), pricing });
  assert.equal(p.totalH, 8000);
});
