// Logic for pay.html: look up a stay by NapPass code and pay it (FR-02, FR-03, UC-03).
import { initI18n, t, applyTranslations } from '../i18n.js';
import { defineComponents } from '../components.js';
import { api, isMock, showDemoHints } from '../api.js';
import { formatCZK, formatTime, formatDate, formatDuration, getQueryParam, showToast, storage } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('pay.pageTitle');

const $ = (id) => document.getElementById(id);
const errorText = (err) => {
  const key = `errors.${err?.code}`;
  const text = t(key);
  return text === key ? t('errors.unknown') : text;
};

let current = null;          // { napPass, session } that is shown
let discountCode = null;     // applied discount code

// ---------------------------------------------------------------------------
// 1. Look up
// ---------------------------------------------------------------------------
async function lookup(code) {
  $('lookup-error').textContent = '';
  $('result').innerHTML = `<p class="muted">${t('common.loading')}</p>`;
  discountCode = null;
  try {
    current = await api.lookupNapPass(code);
    history.replaceState(null, '', `?code=${encodeURIComponent(current.napPass.code)}`);
    render();
  } catch (err) {
    current = null;
    $('result').innerHTML = '';
    $('lookup-error').textContent = errorText(err);
  }
}

$('lookup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('nappass-code').value.trim().toUpperCase();
  if (!code) return;
  lookup(code);
});

// Demo codes (mock mode only)
$('demo-codes').hidden = !showDemoHints;
$('demo-reset').hidden = !isMock;   // reset only for mock data (real DB: docker compose down -v)
document.querySelectorAll('[data-demo]').forEach((btn) => btn.addEventListener('click', () => {
  $('nappass-code').value = btn.dataset.demo;
  lookup(btn.dataset.demo);
}));

// Demo: make NP-DEMO01 unpaid again (forget payments made in this browser)
$('demo-reset').addEventListener('click', () => {
  api.resetMockPayments?.();
  showToast(t('pay.demoResetDone'));
  if (current) lookup(current.napPass.code);
});

// Start: code from the link (?code=…) or the NapPass saved on this device
const startCode = getQueryParam('code') || storage.get('myNapPass')?.code;
if (startCode) {
  $('nappass-code').value = startCode;
  lookup(startCode);
}

// ---------------------------------------------------------------------------
// 2. Show the stay as a receipt ticket
// ---------------------------------------------------------------------------
function line(label, amountH, { minus = false, cls = '' } = {}) {
  const li = document.createElement('li');
  li.className = `${minus ? 'minus' : ''} ${cls}`;
  li.innerHTML = '<span></span><span></span>';
  li.firstChild.textContent = label;
  li.lastChild.textContent = `${minus ? '−' : ''}${formatCZK(amountH)}`;
  return li;
}

function render() {
  const { napPass, session } = current;
  const result = $('result');

  if (!session) {
    result.innerHTML = `<div class="card"><h3>${t('pay.noStayTitle')}</h3><p class="muted" style="margin:0">${t('pay.noStay')}</p></div>`;
    return;
  }

  const node = $('receipt-template').content.cloneNode(true);
  const f = (name) => node.querySelector(`[data-field="${name}"]`);
  const p = session.price;
  const end = session.endedAt ? new Date(session.endedAt) : new Date();

  f('location').textContent = session.location;
  f('sub').textContent = `${t('pay.pod')} ${session.pod} · ${napPass.code}`;
  f('from').textContent = formatTime(session.startedAt);
  f('fromDate').textContent = formatDate(session.startedAt);
  f('to').textContent = session.endedAt ? formatTime(end) : t('pay.now');
  f('toDate').textContent = formatDate(end);
  f('duration').textContent = `${formatDuration(end - new Date(session.startedAt))} · ${t('prices.units', { n: p.units })}`;

  const lines = f('lines');
  lines.append(line(t('prices.lineTariff'), p.basePriceH));
  if (p.longStayOffH) lines.append(line(t('prices.lineLong'), p.longStayOffH, { minus: true }));
  if (p.discountOffH) lines.append(line(session.discountCode || t('pay.discount'), p.discountOffH, { minus: true }));
  if (p.depositH) lines.append(line(t('res.depositLine'), Math.min(p.depositH, p.subtotalH - p.discountOffH), { minus: true }));
  lines.append(line(session.status === 'open' ? t('pay.runningTotal') : t('prices.lineTotal'), p.totalH, { cls: 'total' }));

  if (session.status === 'paid' || session.status === 'free') {
    const stamp = session.status === 'paid' ? 'pay.stampPaid' : (p.depositH ? 'res.stampDeposit' : 'pay.stampFree');
    f('stamp').innerHTML = `<div class="stamp">${t(stamp)}</div>`;
    f('banner').innerHTML = `<p class="muted small" style="margin:0 0 14px">${t('pay.paidAt', { date: formatDate(session.paidAt), time: formatTime(session.paidAt) })}</p>`;
  } else if (session.status === 'open') {
    f('banner').innerHTML = `<div class="status-banner inside">${t('pay.inside')}</div>`;
  } else {
    f('banner').innerHTML = napPass.blocked ? `<div class="status-banner blocked">${t('pay.blocked')}</div>` : '';
    const payment = $('payment-template').content.cloneNode(true);
    f('payment').append(payment);
  }

  applyTranslations(node);
  result.replaceChildren(node);
  if (session.status === 'unpaid') setupPayment();
}

// ---------------------------------------------------------------------------
// 3. Discount code + card payment (BR-09 to BR-13)
// ---------------------------------------------------------------------------
function setupPayment() {
  const total = current.session.price.totalH;
  const free = total === 0;
  $('card-fields').hidden = free;                                  // BR-12: no card for 0 CZK
  $('pay-button').textContent = free ? t('pay.confirmFree') : t('pay.payButton', { price: formatCZK(total) });
  if (discountCode) $('discount').value = discountCode;

  $('discount-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('discount').value.trim().toUpperCase();
    const msg = $('discount-msg');
    try {
      // the NapPass code proves the stay is yours (the stay id alone is not enough)
      const session = await api.previewPayment(current.session.id, {
        discountCode: code || null, napPassCode: current.napPass.code,
      });
      discountCode = code || null;
      current.session = session;
      render();
      $('discount-msg').style.color = 'var(--free)';
      $('discount-msg').textContent = code ? t('pay.discountOk', { code }) : '';
    } catch (err) {
      msg.style.color = 'var(--alert)';
      msg.textContent = errorText(err);
    }
  });

  // Helpers while typing: "4111111111111111" → "4111 1111 1111 1111", "1228" → "12/28"
  $('card-number').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  });
  $('card-expiry').addEventListener('input', (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  });
  $('card-cvc').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); });

  $('pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('pay-button');
    $('pay-error').textContent = '';
    button.disabled = true;
    button.textContent = t('pay.paying');
    try {
      const card = free ? null : {
        number: $('card-number').value, expiry: $('card-expiry').value, cvc: $('card-cvc').value,
      };
      const { session, napPassUnblocked } = await api.paySession(current.session.id, {
        discountCode, card, napPassCode: current.napPass.code,
      });
      current = { napPass: { ...current.napPass, blocked: !napPassUnblocked }, session };
      discountCode = null;
      render();
      showToast(napPassUnblocked ? t('pay.successUnblocked') : t('pay.success'));
    } catch (err) {
      $('pay-error').textContent = errorText(err);
      button.disabled = false;
      button.textContent = free ? t('pay.confirmFree') : t('pay.payButton', { price: formatCZK(total) });
    }
  });
}
