// Logic for prices.html: tariffs, long-stay table and price calculator (FR-09).
import { initI18n, t } from '../i18n.js';
import { defineComponents } from '../components.js';
import { api } from '../api.js';
import { calculatePrice } from '../pricing.js';
import { formatCZK, formatDuration } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('prices.pageTitle');

const $ = (id) => document.getElementById(id);
const HOTEL_PRICE_H = 250000;   // rough price of an airport hotel night, for comparison
const STUDENT = { type: 'percent', value: 20 };

const pricing = await api.getPricing();
const day = pricing.tariffs.find((x) => x.name === 'day');
const night = pricing.tariffs.find((x) => x.name === 'night');
const unitsPerHour = 60 / pricing.unitMinutes;

// ---------------------------------------------------------------------------
// 1. Tariff cards
// ---------------------------------------------------------------------------
const SUN = `<svg class="tariff-icon" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="#e0a12e" stroke-width="2.4" stroke-linecap="round"><circle cx="24" cy="24" r="9" fill="#ffc857"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6M9.9 9.9l4.2 4.2M33.9 33.9l4.2 4.2M9.9 38.1l4.2-4.2M33.9 14.1l4.2-4.2"/></svg>`;
const MOON = `<svg class="tariff-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M30 6a18 18 0 1 0 12 28A15 15 0 0 1 30 6z" fill="#ffc857"/></svg>`;

function tariffCard(tariff, cls, icon) {
  return `
    <article class="tariff ${cls}">
      ${icon}
      <div class="tariff-name">${t(`prices.${tariff.name}`)}</div>
      <div class="tariff-time">${tariff.startsAt} – ${tariff.endsAt}</div>
      <div class="tariff-price">${formatCZK(tariff.pricePerUnitH)}<small>/ ${pricing.unitMinutes} min</small></div>
      <p class="tariff-hour">${t('prices.perHour', { price: formatCZK(tariff.pricePerUnitH * unitsPerHour) })}</p>
    </article>`;
}
$('tariffs').innerHTML = tariffCard(day, 'tariff-day', SUN) + tariffCard(night, 'tariff-night', MOON);

// ---------------------------------------------------------------------------
// 2. Long-stay steps: bar + table
// ---------------------------------------------------------------------------
const steps = [...pricing.longStaySteps].sort((a, b) => a.fromMinute - b.fromMinute);
const maxMin = pricing.maxStayMinutes;
const hours = (min) => `${min / 60} h`;

$('stay-bar').innerHTML = steps.map((step, i) => {
  const to = steps[i + 1]?.fromMinute ?? maxMin;
  const label = step.percentOff === 0 ? t('prices.fullPrice') : `−${step.percentOff} %`;
  return `<div class="stay-seg" style="flex:${to - step.fromMinute}"><strong>${label}</strong><span>${hours(step.fromMinute)}–${hours(to)}</span></div>`;
}).join('');
$('stay-axis').innerHTML = [...steps.map((s) => s.fromMinute), maxMin].map((m) => `<span>${hours(m)}</span>`).join('');

const discounted = (price, pct) => formatCZK(Math.round((price * (100 - pct)) / 100));
$('steps-body').innerHTML = steps.map((step, i) => {
  const to = steps[i + 1]?.fromMinute ?? maxMin;
  return `
    <tr>
      <td>${t('prices.hourRange', { from: step.fromMinute / 60, to: to / 60 })}</td>
      <td><span class="pct${step.percentOff ? '' : ' zero'}">${step.percentOff ? `−${step.percentOff} %` : '0 %'}</span></td>
      <td class="num">${discounted(day.pricePerUnitH, step.percentOff)}</td>
      <td class="num">${discounted(night.pricePerUnitH, step.percentOff)}</td>
    </tr>`;
}).join('');

// ---------------------------------------------------------------------------
// 3. Calculator
// ---------------------------------------------------------------------------
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());

/** "22:00" today in Prague → Date. Uses the real Prague offset (summer/winter time). */
function pragueToday(hhmm) {
  const guess = new Date(`${today}T${hhmm}:00Z`);
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess);
  const [h, m] = shown.split(':').map(Number);
  const [wantH, wantM] = hhmm.split(':').map(Number);
  return new Date(guess.getTime() - ((h * 60 + m) - (wantH * 60 + wantM)) * 60_000);
}

function line(label, amountH, minus = false, cls = '') {
  return `<li class="${minus ? 'minus' : ''} ${cls}"><span>${label}</span><span>${minus ? '−' : ''}${formatCZK(amountH)}</span></li>`;
}

function updateCalc() {
  const from = $('calc-from').value;
  const to = $('calc-to').value;
  if (!from || !to) return;
  const start = pragueToday(from);
  let end = pragueToday(to);
  if (end <= start) end = new Date(end.getTime() + 86_400_000);   // leaving the next day
  const student = $('calc-student').checked;
  const p = calculatePrice({ start, end, pricing, discount: student ? STUDENT : null });
  const minutes = (end - start) / 60_000;

  $('calc-total').textContent = formatCZK(p.totalH);
  $('calc-meta').textContent = `${formatDuration(end - start)} · ${t('prices.units', { n: p.units })}`;
  $('calc-lines').innerHTML =
    line(t('prices.lineTariff'), p.basePriceH) +
    (p.longStayOffH ? line(t('prices.lineLong'), p.longStayOffH, true) : '') +
    (p.discountOffH ? line('STUDENT20', p.discountOffH, true) : '') +
    line(t('prices.lineTotal'), p.totalH, false, 'total');

  const overnight = minutes >= 360;
  $('calc-compare').hidden = !overnight || minutes > maxMin;
  $('calc-compare').textContent = t('prices.hotel', { price: formatCZK(HOTEL_PRICE_H), save: formatCZK(HOTEL_PRICE_H - p.totalH) });
  $('calc-warn').hidden = minutes <= maxMin;
  $('calc-warn').textContent = t('prices.tooLong', { h: maxMin / 60 });
}

$('calc-form').addEventListener('input', updateCalc);
document.querySelectorAll('[data-preset]').forEach((btn) => btn.addEventListener('click', () => {
  const [from, to] = btn.dataset.preset.split('-');
  $('calc-from').value = from;
  $('calc-to').value = to;
  updateCalc();
}));
updateCalc();
