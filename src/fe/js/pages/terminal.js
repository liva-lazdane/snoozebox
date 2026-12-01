// Virtual pod terminal (FR-30 to FR-34, UC-02).
// Simulates the screen at the pod door: scan NapPass → door opens → inside → leave → pay.
import { initI18n, t, getLang, setLang } from '../i18n.js';
import { defineComponents, getCurrentUser } from '../components.js';
import { api, showDemoHints } from '../api.js';
import { calculatePrice, tariffAt, pragueMinuteOfDay } from '../pricing.js';
import { formatCZK, formatTime, formatDuration, errorMessage, getQueryParam, storage } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('terminal.pageTitle');

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 5000;
const CODE_RE = /NP-[A-Z0-9]{6}/;

let podId = Number(getQueryParam('pod') || storage.get('terminal.podId')) || null;
let pod = null;            // latest pod state from the API
let pricing = null;        // tariffs for the running price
let screen = null;         // which screen is visible
let busy = false;          // an enter/leave call is running
let backTimer = null;

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------
const TRANSIENT = ['ok', 'no', 'bye'];   // these screens are not replaced by the 5-second refresh

function show(name) {
  screen = name;
  document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== `s-${name}`; });
  if (name !== 'idle') stopCamera();
  clearTimeout(backTimer);
}

/** Go back to the normal screen for the pod's current state after `ms` */
function backAfter(ms) {
  clearTimeout(backTimer);
  backTimer = setTimeout(() => { screen = null; refresh(); }, ms);
}

// ---------------------------------------------------------------------------
// Top bar: clock, language, settings
// ---------------------------------------------------------------------------
const tick = () => { $('t-clock').textContent = formatTime(new Date()); };
tick();
setInterval(tick, 10_000);
$('t-lang').textContent = getLang() === 'cs' ? 'EN' : 'CZ';
$('t-lang').addEventListener('click', () => setLang(getLang() === 'cs' ? 'en' : 'cs'));
$('t-settings').addEventListener('click', openSetup);

// ---------------------------------------------------------------------------
// Setup: choose location + pod (FR-30)
// ---------------------------------------------------------------------------
let mapData = null;

async function openSetup() {
  show('setup');
  $('t-settings').hidden = true;
  mapData = mapData ?? await api.getPods();
  const locSelect = $('setup-location');
  locSelect.replaceChildren(...mapData.locations.map((l) => new Option(l.name, l.id)));
  const current = mapData.locations.find((l) => l.pods.some((p) => p.id === podId));
  if (current) locSelect.value = current.id;
  fillPods();
}

function fillPods() {
  const loc = mapData.locations.find((l) => l.id === Number($('setup-location').value));
  $('setup-pod').replaceChildren(...loc.pods.map((p) => new Option(`${p.label} – ${t(`dash.state.${p.state}`)}`, p.id)));
  if (loc.pods.some((p) => p.id === podId)) $('setup-pod').value = podId;
}
$('setup-location').addEventListener('change', fillPods);

$('setup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  podId = Number($('setup-pod').value);
  storage.set('terminal.podId', podId);
  history.replaceState(null, '', `?pod=${podId}`);
  screen = null;
  refresh();
});

// ---------------------------------------------------------------------------
// Load the pod state and show the matching screen
// ---------------------------------------------------------------------------
async function refresh() {
  if (!podId || screen === 'setup' || TRANSIENT.includes(screen) || busy) return;
  try {
    pod = await api.getTerminalPod(podId);
  } catch (err) {
    if (err.code === 'pod_not_found') return openSetup();
    return;   // network problem: keep the current screen, try again in 5 s
  }
  $('t-settings').hidden = false;
  $('t-where').textContent = `${pod.locationName} · ${t('pay.pod')} ${pod.label}`;

  if (pod.state === 'free') {
    if (screen !== 'idle') {
      show('idle');
      $('code-input').value = '';
      startCamera();
    }
    showTariff();
  } else if (pod.state === 'occupied') {
    show('inside');
    $('inside-code').textContent = pod.session?.napPassCode ?? '';
    updateInside();
  } else {
    show('unavailable');
    $('un-icon').textContent = pod.state === 'cleaning' ? '🧹' : '⚠';
    $('un-title').textContent = t(pod.state === 'cleaning' ? 'terminal.cleaningTitle' : 'terminal.outTitle');
  }
}

function showTariff() {
  if (!pricing) return;
  const tariff = tariffAt(pragueMinuteOfDay(new Date()), pricing.tariffs);
  if (!tariff) return;
  $('t-tariff').innerHTML = '';
  $('t-tariff').append(
    document.createTextNode(`${t('terminal.nowTariff', { name: t(`prices.${tariff.name}`) !== `prices.${tariff.name}` ? t(`prices.${tariff.name}`) : tariff.name })}: `),
    Object.assign(document.createElement('strong'), { textContent: `${formatCZK(tariff.pricePerUnitH)} / ${pricing.unitMinutes} min` }),
  );
}

// ---------------------------------------------------------------------------
// Inside: timer, running price, reminder (FR-33), leave (FR-32)
// ---------------------------------------------------------------------------
function updateInside() {
  if (screen !== 'inside' || !pod?.session) return;
  const start = new Date(pod.session.startedAt);
  const ms = Date.now() - start;
  const s = Math.floor(ms / 1000);
  $('inside-timer').textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const price = pricing ? calculatePrice({ start, end: new Date(), pricing }).totalH : pod.session.price.totalH;
  $('inside-price').textContent = formatCZK(price);

  const minutes = ms / 60_000;
  const left = Math.ceil(pod.maxStayMinutes - minutes);
  $('inside-reminder').hidden = !(left > 0 && left <= pod.reminderMinutes);
  $('inside-reminder').textContent = `⏰ ${t('terminal.reminder', { min: left, h: pod.maxStayMinutes / 60 })}`;
  $('inside-overstay').hidden = left > 0;
  $('inside-overstay').textContent = `⏰ ${t('terminal.overstay', { h: pod.maxStayMinutes / 60 })}`;
}
setInterval(updateInside, 1000);

$('leave').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  $('leave').disabled = true;
  try {
    const { session } = await api.terminalExit(podId);   // the door ALWAYS opens (BR-02)
    show('bye');
    if (session) {
      const end = new Date(session.endedAt);
      $('bye-duration').textContent = `${formatDuration(end - new Date(session.startedAt))} · ${t('prices.units', { n: session.price.units })}`;
      $('bye-price').textContent = formatCZK(session.price.totalH);
      $('bye-note').textContent = [
        session.price.depositH ? t('res.depositDeducted', { deposit: formatCZK(session.price.depositH) }) : '',
        t(session.status === 'free' ? 'terminal.byeFree' : 'terminal.byePay'),
      ].filter(Boolean).join(' ');
      $('bye-qr').setAttribute('code', `${location.origin}/pay.html?code=${encodeURIComponent(session.napPassCode)}`);
    }
    backAfter(30_000);
  } catch (err) {
    show('no');
    $('no-reason').textContent = errorMessage(err);
    backAfter(6000);
  } finally {
    busy = false;
    $('leave').disabled = false;
  }
});

$('bye-done').addEventListener('click', () => { screen = null; refresh(); });
$('no-back').addEventListener('click', () => { screen = null; refresh(); });

// ---------------------------------------------------------------------------
// Enter: NapPass code from the camera or typed (FR-31, BR-01)
// ---------------------------------------------------------------------------
async function enter(rawCode) {
  const code = String(rawCode).trim().toUpperCase();
  if (busy || !code) return;
  busy = true;
  try {
    const { session } = await api.terminalEnter(podId, code);
    show('ok');
    pod = { ...pod, state: 'occupied', session };
    setTimeout(() => { busy = false; screen = null; refresh(); }, 2500);
    return;
  } catch (err) {
    show('no');
    $('no-reason').textContent = errorMessage(err);
    // Blocked NapPass: show a QR code to pay right away
    $('no-pay').hidden = err.code !== 'nappass_blocked';
    if (err.code === 'nappass_blocked') $('no-pay-qr').setAttribute('code', `${location.origin}/pay.html?code=${encodeURIComponent(code)}`);
    backAfter(8000);
  }
  busy = false;
}

$('code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  enter($('code-input').value);
});

// ---------------------------------------------------------------------------
// Camera + QR scanning with jsQR (works only on localhost or HTTPS – NFR-09)
// ---------------------------------------------------------------------------
let stream = null;
let scanTimer = null;
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

async function startCamera() {
  if (stream) return;
  const msg = $('camera-msg');
  if (!navigator.mediaDevices?.getUserMedia || typeof window.jsQR !== 'function') {
    msg.textContent = t('terminal.cameraUnavailable');
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (err) {
    msg.textContent = t(err.name === 'NotAllowedError' ? 'terminal.cameraDenied' : 'terminal.cameraUnavailable');
    return;
  }
  if (screen !== 'idle') { stopCamera(); return; }
  const video = $('video');
  video.srcObject = stream;
  await video.play().catch(() => {});
  $('scanner-off').hidden = true;
  scanTimer = setInterval(scanFrame, 200);   // 5 pictures per second are enough
}

function scanFrame() {
  const video = $('video');
  if (busy || !video.videoWidth) return;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = window.jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
  const match = result?.data && CODE_RE.exec(result.data.toUpperCase());
  if (match) enter(match[0]);
}

function stopCamera() {
  clearInterval(scanTimer);
  scanTimer = null;
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  $('video').srcObject = null;
  $('scanner-off').hidden = false;
}

$('camera-on').addEventListener('click', startCamera);
window.addEventListener('pagehide', stopCamera);

// ---------------------------------------------------------------------------
// Demo helper: click a demo NapPass instead of scanning
// ---------------------------------------------------------------------------
if (showDemoHints) {
  $('t-demo').hidden = false;
  document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => {
    if (screen === 'idle') enter(b.dataset.demo);
  }));
  const mine = storage.get('myNapPass')?.code;
  if (mine) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn-link', textContent: mine });
    b.addEventListener('click', () => { if (screen === 'idle') enter(mine); });
    $('t-demo').append(b);
  }
}

// ---------------------------------------------------------------------------
// Start (operator only – ADR-08)
// ---------------------------------------------------------------------------
const user = getCurrentUser();
if (!user) {
  location.replace('sign_in.html?flash=signInFirst&next=terminal.html');
} else if (user.role !== 'operator') {
  show('setup');
  $('setup-form').hidden = true;
  $('setup-error').textContent = t('dash.noAccess');
} else {
  pricing = await api.getPricing();
  if (podId) refresh(); else openSetup();
  setInterval(refresh, REFRESH_MS);
  setInterval(async () => { pricing = await api.getPricing(); }, 60_000);
}
