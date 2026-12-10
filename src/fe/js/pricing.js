// =============================================================================
// ⚠️  THIS FILE EXISTS TWICE – ALWAYS CHANGE BOTH COPIES (they must stay identical):
//     src/fe/js/pricing.js         → used in the BROWSER (price list, calculator)
//     src/be/src/lib/pricing.js    → used on the SERVER (the price you really pay)
//
// Why two copies? The browser gets its files from src/fe (nginx), the backend container
// contains only src/be. Without a build tool, one file cannot be shared by both.
// Easiest way to change it: edit src/fe/js/pricing.js, then copy it over the backend file:
//     Copy-Item src/fe/js/pricing.js src/be/src/lib/pricing.js
// Two tests FAIL if the copies are ever different:
//     src/fe/js/pricing.test.js  and  src/be/test/unit/pricing.test.js
// =============================================================================
//
// Price calculation (BR-06 to BR-12) as a PURE function: same input → same output,
// no database, no network (ADR-05). All money in haléře (100 h = 1 CZK).

const TIME_ZONE = 'Europe/Prague';
const MINUTE = 60 * 1000;

const pragueTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Date → minutes since midnight in Prague, e.g. 22:05 → 1325 */
export function pragueMinuteOfDay(date) {
  const [h, m] = pragueTime.format(date).split(':').map(Number);
  return h * 60 + m;
}

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Which tariff is valid at this minute of the day? Handles tariffs over midnight (22:00–06:00). */
export function tariffAt(minuteOfDay, tariffs) {
  return tariffs.find((tariff) => {
    const from = toMinutes(tariff.startsAt);
    const to = toMinutes(tariff.endsAt);
    return from < to
      ? minuteOfDay >= from && minuteOfDay < to          // e.g. 06:00–22:00
      : minuteOfDay >= from || minuteOfDay < to;         // e.g. 22:00–06:00 (over midnight)
  });
}

/** Long-stay discount in % for a unit that starts `minutesIntoStay` after the start (BR-08). */
export function longStayPercent(minutesIntoStay, steps) {
  let percent = 0;
  for (const step of steps) {
    if (minutesIntoStay >= step.fromMinute) percent = Math.max(percent, step.percentOff);
  }
  return percent;
}

/** Number of started units, minimum 1 (BR-06). 15:00 min → 1, 15:01 min → 2. */
export function countUnits(start, end, unitMinutes = 15) {
  const ms = Math.max(0, new Date(end) - new Date(start));
  return Math.max(1, Math.ceil(ms / (unitMinutes * MINUTE)));
}

/** Round to whole CZK (BR-11) */
const roundToCzk = (halere) => Math.round(halere / 100) * 100;

/**
 * Calculate the price of a stay.
 * @param {object} p
 * @param {Date|string} p.start
 * @param {Date|string} p.end
 * @param {object} p.pricing   { tariffs, longStaySteps, unitMinutes }
 * @param {object} [p.discount] { type: 'percent'|'fixed', value }  value = % or haléře
 * @returns {{ units, basePriceH, longStayOffH, subtotalH, discountOffH, totalH }}
 */
export function calculatePrice({ start, end, pricing, discount = null }) {
  const unitMinutes = pricing.unitMinutes ?? 15;
  const startDate = new Date(start);
  const units = countUnits(startDate, end, unitMinutes);

  let basePriceH = 0;
  let afterLongStay = 0;
  for (let i = 0; i < units; i++) {
    const unitStart = new Date(startDate.getTime() + i * unitMinutes * MINUTE);
    const tariff = tariffAt(pragueMinuteOfDay(unitStart), pricing.tariffs);   // BR-07
    if (!tariff) throw new Error(`No tariff for ${unitStart.toISOString()}`);
    const percent = longStayPercent(i * unitMinutes, pricing.longStaySteps);   // BR-08
    basePriceH += tariff.pricePerUnitH;
    afterLongStay += (tariff.pricePerUnitH * (100 - percent)) / 100;
  }

  const subtotalH = roundToCzk(afterLongStay);
  const longStayOffH = basePriceH - subtotalH;
  const { discountOffH, totalH } = applyDiscount(subtotalH, discount);

  return { units, basePriceH, longStayOffH, subtotalH, discountOffH, totalH };
}

/**
 * BR-09: one discount code on top of the subtotal, never below 0, total rounded to whole CZK (BR-11).
 * Used alone when an already finished stay is paid (its subtotal was saved when the user left).
 */
export function applyDiscount(subtotalH, discount = null) {
  let codeOff = 0;
  if (discount?.type === 'percent') codeOff = (subtotalH * discount.value) / 100;
  if (discount?.type === 'fixed') codeOff = discount.value;
  const totalH = roundToCzk(Math.max(0, subtotalH - codeOff));
  return { discountOffH: subtotalH - totalH, totalH };   // what the code really saved (after rounding)
}
