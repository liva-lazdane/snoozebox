// Logic for home.html: free pods list + "Get your NapPass" dialog.
import { initI18n, t } from '../i18n.js';
import { defineComponents } from '../components.js';
import { api } from '../api.js';
import { formatCZK, formatTime, normalizePhone, formatPhone, storage } from '../utils.js';

const REFRESH_MS = 30_000;   // reload free pods every 30 s
const RESEND_SECONDS = 45;   // wait before "send code again"

await initI18n();
await defineComponents();
document.title = t('home.pageTitle');

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// 1. Free pods per location as a "departure board" (FR-04)
// ---------------------------------------------------------------------------
function boardRow(loc) {
  const tr = document.createElement('tr');
  const full = loc.podsFree === 0;
  // one small square per pod: lit = free
  const dots = Array.from({ length: loc.podsTotal }, (_, i) =>
    `<span class="pod-dot${i < loc.podsFree ? ' is-free' : ''}"></span>`).join('');
  tr.innerHTML = `
    <td><span class="board-place"></span><span class="board-city"></span></td>
    <td><span class="pod-dots" role="img" aria-label="${t('home.freeOf', { free: loc.podsFree, total: loc.podsTotal })}">${dots}</span></td>
    <td class="num">
      <span class="board-count${full ? ' is-full' : ''}">${loc.podsFree}<small> / ${loc.podsTotal}</small></span>
      ${full ? `<span class="board-full-label">${t('home.full')}</span>` : ''}
    </td>`;
  // textContent (not innerHTML) for data → no HTML injection
  tr.querySelector('.board-place').textContent = loc.name;
  tr.querySelector('.board-city').textContent = loc.city;
  return tr;
}

async function loadLocations() {
  try {
    const locations = await api.getLocations();
    $('board-body').replaceChildren(...locations.map(boardRow));
    $('updated-at').textContent = t('home.updated', { time: formatTime(new Date()) });
  } catch {
    $('updated-at').textContent = t('home.loadError');
  }
}

loadLocations();
setInterval(loadLocations, REFRESH_MS);

const cheapest = formatCZK(3000);
$('fact-price').textContent = t('home.factPrice', { price: cheapest });
$('price-title').textContent = t('home.priceTitle', { price: cheapest });

// ---------------------------------------------------------------------------
// 2. NapPass dialog (UC-01): phone → SMS code → QR
// ---------------------------------------------------------------------------
const dialog = $('nappass-dialog');
const steps = { phone: $('step-phone'), code: $('step-code'), done: $('step-done') };
let currentPhone = null;
let resendTimer = null;

const stepTitles = { phone: 'napPass.title', code: 'napPass.codeTitle', done: 'napPass.doneTitle' };

function showStep(name) {
  for (const [key, el] of Object.entries(steps)) el.hidden = key !== name;
  $('dialog-title').textContent = t(stepTitles[name]);
  const firstInput = steps[name].querySelector('input');
  if (firstInput) firstInput.focus();
}

function setError(inputId, errorId, code) {
  $(errorId).textContent = code ? t(`errors.${code}`) : '';
  $(inputId).setAttribute('aria-invalid', code ? 'true' : 'false');
}

function errorCode(err) {
  return err?.code && t(`errors.${err.code}`) !== `errors.${err.code}` ? err.code : 'unknown';
}

/** +420777123456 → "+420 777 *** 456" (privacy on screenshots) */
function maskPhone(phone) {
  const parts = formatPhone(phone).split(' ');
  if (parts.length === 4) parts[2] = '***';
  return parts.join(' ');
}

function startResendCountdown() {
  let left = RESEND_SECONDS;
  const btn = $('resend');
  btn.disabled = true;
  btn.textContent = t('napPass.resendIn', { s: left });
  clearInterval(resendTimer);
  resendTimer = setInterval(() => {
    left--;
    if (left <= 0) {
      clearInterval(resendTimer);
      btn.disabled = false;
      btn.textContent = t('napPass.resend');
    } else {
      btn.textContent = t('napPass.resendIn', { s: left });
    }
  }, 1000);
}

function showNapPass(napPass, existing) {
  $('nappass-qr').setAttribute('code', napPass.code);
  $('nappass-code').textContent = napPass.code;
  $('ticket-phone').textContent = maskPhone(napPass.phone);
  $('existing-note').hidden = !existing;
  showStep('done');
}

async function sendCode() {
  const result = await api.requestPhoneCode(currentPhone);
  $('code-sent-to').textContent = t('napPass.codeSentTo', { phone: formatPhone(currentPhone) });
  // Demo only: SMS is a stub, so we show the code on screen
  $('demo-code').hidden = !result.demoCode;
  if (result.demoCode) $('demo-code').textContent = t('napPass.demoCode', { code: result.demoCode });
  $('code').value = '';
  setError('code', 'code-error', null);
  startResendCountdown();
}

function setBusy(form, busy) {
  form.querySelectorAll('button').forEach((b) => { if (!b.id) b.disabled = busy; });
  form.setAttribute('aria-busy', String(busy));
}

// Open dialog
$('get-nappass').addEventListener('click', () => {
  showStep('phone');
  dialog.showModal();
  setError('phone', 'phone-error', null);
});

// Show NapPass saved on this device
const saved = storage.get('myNapPass');
if (saved) $('show-nappass').hidden = false;
$('show-nappass').addEventListener('click', () => {
  dialog.showModal();
  showNapPass(storage.get('myNapPass'), false);
});

// Close buttons
dialog.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => dialog.close()));
dialog.addEventListener('close', () => clearInterval(resendTimer));

// Step 1 → send SMS code
steps.phone.addEventListener('submit', async (e) => {
  e.preventDefault();
  const phone = normalizePhone($('phone').value);
  if (!phone) return setError('phone', 'phone-error', 'phone_invalid');
  setError('phone', 'phone-error', null);
  currentPhone = phone;
  setBusy(steps.phone, true);
  try {
    await sendCode();
    showStep('code');
  } catch (err) {
    setError('phone', 'phone-error', errorCode(err));
  } finally {
    setBusy(steps.phone, false);
  }
});

// Step 2 → check code
steps.code.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('code').value.trim();
  if (!/^\d{6}$/.test(code)) return setError('code', 'code-error', 'code_invalid');
  setBusy(steps.code, true);
  try {
    const { napPass, existing } = await api.verifyPhoneCode(currentPhone, code);
    storage.set('myNapPass', napPass);
    $('show-nappass').hidden = false;
    clearInterval(resendTimer);
    showNapPass(napPass, existing);
  } catch (err) {
    setError('code', 'code-error', errorCode(err));
  } finally {
    setBusy(steps.code, false);
  }
});

$('resend').addEventListener('click', async () => {
  try { await sendCode(); } catch (err) { setError('code', 'code-error', errorCode(err)); }
});
$('change-phone').addEventListener('click', () => showStep('phone'));
