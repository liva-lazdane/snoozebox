// Tests for pricing.js – the examples from docs/01_requirements.md, section 8.
// Run (from the project folder):  node --test src/fe/js/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculatePrice, countUnits } from './pricing.js';

test('the browser and server copies of pricing.js are identical', () => {
  const fe = readFileSync(new URL('./pricing.js', import.meta.url), 'utf8');
  const be = readFileSync(new URL('../../be/src/lib/pricing.js', import.meta.url), 'utf8');
  // compare line by line, so line endings (Windows / Linux) do not matter
  assert.deepEqual(be.split(/\r?\n/), fe.split(/\r?\n/),
    'src/be/src/lib/pricing.js differs from src/fe/js/pricing.js – copy the frontend file over the backend file');
});

const pricing = {
  unitMinutes: 15,
  tariffs: [
    { name: 'Day', pricePerUnitH: 5000, startsAt: '06:00', endsAt: '22:00' },
    { name: 'Night', pricePerUnitH: 3000, startsAt: '22:00', endsAt: '06:00' },
  ],
  longStaySteps: [
    { fromMinute: 0, percentOff: 0 },
    { fromMinute: 120, percentOff: 30 },
    { fromMinute: 360, percentOff: 50 },
  ],
};
// November = winter time in Prague (UTC+1)
const prague = (day, hhmm) => new Date(`2026-11-${day}T${hhmm}:00+01:00`);
const STUDENT20 = { type: 'percent', value: 20 };
const FIRSTNAP = { type: 'fixed', value: 5000 };

test('BR-06: started 15 minutes, minimum 1 unit', () => {
  assert.equal(countUnits(prague(20, '14:00'), prague(20, '14:00')), 1);
  assert.equal(countUnits(prague(20, '14:00'), prague(20, '14:15')), 1);
  assert.equal(countUnits(prague(20, '14:00'), new Date(prague(20, '14:15').getTime() + 60_000)), 2);
});

test('40 min in the day = 3 units × 50 = 150 CZK', () => {
  const p = calculatePrice({ start: prague(20, '14:00'), end: prague(20, '14:40'), pricing });
  assert.equal(p.units, 3);
  assert.equal(p.totalH, 15000);
});

test('same with STUDENT20 = 120 CZK', () => {
  const p = calculatePrice({ start: prague(20, '14:00'), end: prague(20, '14:40'), pricing, discount: STUDENT20 });
  assert.equal(p.totalH, 12000);
  assert.equal(p.discountOffH, 3000);
});

test('BR-07: 21:50 → 22:20 = 50 (day) + 30 (night) = 80 CZK', () => {
  const p = calculatePrice({ start: prague(20, '21:50'), end: prague(20, '22:20'), pricing });
  assert.equal(p.totalH, 8000);
});

test('BR-09/12: FIRSTNAP on 30 CZK never goes below 0', () => {
  const p = calculatePrice({ start: prague(20, '23:00'), end: prague(20, '23:10'), pricing, discount: FIRSTNAP });
  assert.equal(p.totalH, 0);
  assert.equal(p.discountOffH, 3000);
});

test('BR-08: delayed flight 22:00 → 08:00 = 896 CZK (1 360 without long-stay discount)', () => {
  const p = calculatePrice({ start: prague(20, '22:00'), end: prague(21, '08:00'), pricing });
  assert.equal(p.units, 40);
  assert.equal(p.basePriceH, 136000);
  assert.equal(p.longStayOffH, 46400);
  assert.equal(p.totalH, 89600);
});

test('BR-11: 896 CZK with STUDENT20 = 717 CZK (rounded to whole CZK)', () => {
  const p = calculatePrice({ start: prague(20, '22:00'), end: prague(21, '08:00'), pricing, discount: STUDENT20 });
  assert.equal(p.totalH, 71700);
  assert.equal(p.subtotalH - p.discountOffH, p.totalH);
});
