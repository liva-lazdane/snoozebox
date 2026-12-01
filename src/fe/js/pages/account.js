// Logic for account.html: my NapPass, student status, discounts, history (FR-10 to FR-14)
import { initI18n, t } from '../i18n.js';
import { defineComponents, getCurrentUser } from '../components.js';
import { api } from '../api.js';
import {
  formatCZK, formatDate, formatTime, formatDuration, formatPhone, errorMessage, showToast, getQueryParam,
} from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('account.pageTitle');

const $ = (id) => document.getElementById(id);

// Only for signed-in users: everyone else goes to the sign-in page
if (getCurrentUser()) {
  start();
} else {
  location.replace('sign_in.html?flash=signInFirst&next=account.html');
}

/** Everything that happens on this page for a signed-in user */
function start() {
  // Welcome message after sign up
  const welcome = getQueryParam('welcome');
  if (welcome) {
    showToast(t(welcome === 'moved' ? 'account.welcomeMoved' : 'account.welcomeNew'), 6000);
    history.replaceState(null, '', 'account.html');
  }

  $('sign-out').addEventListener('click', async () => {
    await api.signOut();
    location.href = 'sign_in.html?flash=signedOut';
  });

  // ISIC (FR-14)
  $('isic-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('isic-error').textContent = '';
    try {
      await api.setIsic($('isic').value);
      showToast(t('account.isicSaved'));
      await load();
    } catch (err) {
      $('isic-error').textContent = errorMessage(err);
    }
  });

  $('isic-remove').addEventListener('click', async () => {
    await api.removeIsic();
    $('isic').value = '';
    await load();
  });

  setupReservationForm();
  // menu link "Rezervace" (account.html#reservations) → scroll to the reservation card
  const toReservations = () => {
    if (location.hash === '#reservations') $('reservations').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  load().then(toReservations);
  window.addEventListener('hashchange', toReservations);
  // clicking the menu link again while already at #reservations does not change the hash → scroll anyway
  document.querySelectorAll('a[href="account.html#reservations"]').forEach((a) => a.addEventListener('click', () => setTimeout(toReservations)));
}

// ---------------------------------------------------------------------------
async function load() {
  const data = await api.getMyAccount();
  const { user, napPass, discounts, sessions } = data;

  $('hello-name').textContent = `${user.name.split(' ')[0]}.`;
  $('hello-email').textContent = user.email;
  $('dashboard-link').hidden = user.role !== 'operator';

  renderNapPass(napPass);
  renderStudent(user);
  renderDiscounts(discounts);
  renderHistory(sessions);
  await loadReservations(napPass);
}

// ---------------------------------------------------------------------------
// Reservations with a deposit (bonus FR-40, FR-41, BR-18 to BR-25)
// ---------------------------------------------------------------------------
const RES_STATUS = {
  active: ['badge-occupied', 'res.stActive'],
  used: ['badge-free', 'res.stUsed'],
  cancelled: ['badge-none', 'res.stCancelled'],
  no_show: ['badge-alert', 'res.stNoShow'],
  failed: ['badge-out', 'res.stFailed'],
};
let depositH = 10000;

async function loadReservations(napPass) {
  let data;
  try {
    data = await api.getMyReservations();
  } catch (err) {
    $('res-form').hidden = true;
    $('res-blocked').hidden = false;
    $('res-blocked').textContent = errorMessage(err);
    return;
  }
  depositH = data.depositH;
  $('res-rules').textContent = t('res.rules', {
    deposit: formatCZK(depositH), before: data.holdBeforeMinutes, after: data.holdAfterMinutes, free: data.freeCancelMinutes / 60,
  });
  $('res-submit').textContent = t('res.submit', { deposit: formatCZK(depositH) });
  renderReservations(data.reservations);

  // BR-18: one active reservation at a time, and not with an unpaid stay
  const hasActive = data.reservations.some((r) => r.status === 'active');
  const blocked = napPass?.blocked;
  $('res-form').hidden = hasActive || blocked;
  $('res-blocked').hidden = !(hasActive || blocked);
  $('res-blocked').textContent = blocked ? t('res.blockedNote') : t('res.oneAtATime');
  if (!hasActive && !blocked) await fillReservationChoices();
}

function renderReservations(list) {
  const ul = $('res-list');
  ul.replaceChildren();
  for (const r of list.slice(0, 5)) {
    const [badge, label] = RES_STATUS[r.status];
    const li = document.createElement('li');
    li.innerHTML = `
      <div class="res-when"><strong></strong><span class="badge ${badge}"></span></div>
      <div class="res-place"></div>
      <div class="res-meta muted small"></div>`;
    li.querySelector('strong').textContent = `${formatDate(r.startsAt)} · ${formatTime(r.startsAt)}`;
    li.querySelector('.badge').textContent = t(label);
    li.querySelector('.res-place').textContent = r.locationName;
    li.querySelector('.res-meta').textContent = r.status === 'active'
      ? t('res.activeMeta', { from: formatTime(r.holdFrom), until: formatTime(r.holdUntil), deposit: formatCZK(r.depositH) })
      : t(r.refunded ? 'res.depositRefunded' : (r.status === 'used' ? 'res.depositUsed' : 'res.depositKept'), { deposit: formatCZK(r.depositH) });

    if (r.status === 'active') {
      const free = Date.now() <= Date.parse(r.freeCancelUntil);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-link small';
      btn.textContent = t(free ? 'res.cancelFree' : 'res.cancelPaid', { deposit: formatCZK(r.depositH) });
      // Two clicks: the first asks, the second cancels (no pop-up dialogs)
      btn.addEventListener('click', async () => {
        if (!btn.dataset.confirm) {
          btn.dataset.confirm = '1';
          btn.textContent = t('res.reallyCancel');
          setTimeout(() => { delete btn.dataset.confirm; btn.textContent = t(free ? 'res.cancelFree' : 'res.cancelPaid', { deposit: formatCZK(r.depositH) }); }, 4000);
          return;
        }
        try {
          const result = await api.cancelReservation(r.id);
          showToast(t(result.refunded ? 'res.cancelledRefunded' : 'res.cancelledKept', { deposit: formatCZK(r.depositH) }), 6000);
          await load();
        } catch (err) {
          showToast(errorMessage(err));
        }
      });
      li.append(btn);
    }
    ul.append(li);
  }
  if (!list.length) ul.innerHTML = `<li class="muted">${t('res.none')}</li>`;
}

/** Locations + start times: 15-minute steps from 15 min to 24 h ahead (FR-40), grouped by day */
async function fillReservationChoices() {
  const locations = await api.getLocations();
  const locSelect = $('res-location');
  const keep = locSelect.value;
  locSelect.replaceChildren(...locations.map((l) => new Option(`${l.name} (${l.city})`, l.id)));
  if (keep) locSelect.value = keep;

  const STEP = 15 * 60_000;
  const first = Math.ceil((Date.now() + STEP) / STEP) * STEP;
  const last = Date.now() + 24 * 3600_000;
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' });
  const today = dayKey.format(new Date());
  const groups = new Map();
  for (let ts = first; ts <= last; ts += STEP) {
    const d = new Date(ts);
    const key = dayKey.format(d);
    if (!groups.has(key)) {
      const group = document.createElement('optgroup');
      group.label = `${t(key === today ? 'res.today' : 'res.tomorrow')} · ${formatDate(d)}`;
      groups.set(key, group);
    }
    groups.get(key).append(new Option(formatTime(d), d.toISOString()));
  }
  const timeSelect = $('res-time');
  timeSelect.replaceChildren(...groups.values());
  // suggest a time at least 1 h ahead, so free cancellation is still possible
  const suggested = [...timeSelect.options].find((o) => Date.parse(o.value) >= Date.now() + 3600_000);
  if (suggested) timeSelect.value = suggested.value;
}

function setupReservationForm() {
  $('res-card').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  });
  $('res-expiry').addEventListener('input', (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  });
  $('res-cvc').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); });

  $('res-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('res-error').textContent = '';
    const button = $('res-submit');
    button.disabled = true;
    try {
      const r = await api.createReservation({
        locationId: Number($('res-location').value),
        startsAt: $('res-time').value,
        card: { number: $('res-card').value, expiry: $('res-expiry').value, cvc: $('res-cvc').value },
      });
      ['res-card', 'res-expiry', 'res-cvc'].forEach((id) => { $(id).value = ''; });
      showToast(t('res.created', { place: r.locationName, time: `${formatDate(r.startsAt)} ${formatTime(r.startsAt)}` }), 6000);
      await load();
    } catch (err) {
      $('res-error').textContent = errorMessage(err);
    } finally {
      button.disabled = false;
    }
  });
}

function renderNapPass(np) {
  if (!np) return;
  $('np-qr').setAttribute('code', np.code);
  $('np-code').textContent = np.code;
  const parts = formatPhone(np.phone).split(' ');
  if (parts.length === 4) parts[2] = '***';
  $('np-phone').textContent = parts.join(' ');
  $('np-status').className = `np-status ${np.blocked ? 'blocked' : 'ok'}`;
  $('np-status').textContent = t(np.blocked ? 'account.statusBlocked' : 'account.statusReady');
  $('np-pay').hidden = !np.blocked;
  $('np-pay').href = `pay.html?code=${encodeURIComponent(np.code)}`;
}

function renderStudent(user) {
  const isStudent = Boolean(user.isic);
  $('student-yes').hidden = !isStudent;
  $('isic-form').hidden = isStudent;
  if (isStudent) {
    // show only the start and the end of the number
    $('isic-masked').textContent = `${user.isic.slice(0, 4)} •••• •••• ${user.isic.slice(-4)}`;
  }
}

function renderDiscounts(list) {
  const audienceText = { public: t('account.forEveryone'), students: t('account.forStudents'), assigned: t('account.forYou') };
  $('discount-list').innerHTML = '';
  if (!list.length) {
    $('discount-list').innerHTML = `<li class="muted">${t('account.noDiscounts')}</li>`;
    return;
  }
  for (const d of list) {
    const li = document.createElement('li');
    if (d.used) li.classList.add('used');
    const value = d.type === 'percent' ? `−${d.value} %` : `−${formatCZK(d.value)}`;
    li.innerHTML = `
      <span><span class="code-chip" style="margin:0 10px 0 0"></span><span class="muted small"></span></span>
      <span class="value"></span>`;
    li.querySelector('.code-chip').textContent = d.code;
    li.querySelector('.muted').textContent = d.used ? t('account.used') : audienceText[d.audience];
    li.querySelector('.value').textContent = value;
    $('discount-list').append(li);
  }
}

const STATUS = {
  paid: ['badge-free', 'account.stPaid'],
  free: ['badge-free', 'account.stFree'],
  unpaid: ['badge-alert', 'account.stUnpaid'],
  open: ['badge-occupied', 'account.stOpen'],
};

function renderHistory(sessions) {
  const list = $('history');
  list.innerHTML = '';
  if (!sessions.length) {
    list.innerHTML = `<li class="muted" style="display:block">${t('account.noHistory')}</li>`;
    return;
  }
  for (const s of sessions) {
    const end = s.endedAt ? new Date(s.endedAt) : new Date();
    const [badge, label] = s.status === 'free' && s.price.depositH ? ['badge-free', 'res.stampDeposit'] : STATUS[s.status];
    const li = document.createElement('li');
    li.innerHTML = `
      <div class="h-date"></div>
      <div><div class="h-place"></div><div class="h-meta"></div></div>
      <div class="h-price"><div class="amount"></div><span class="badge ${badge}"></span></div>`;
    li.querySelector('.h-date').innerHTML = `${formatDate(s.startedAt)}<br>${formatTime(s.startedAt)}`;
    li.querySelector('.h-place').textContent = `${s.location} · ${s.pod}`;
    li.querySelector('.h-meta').textContent =
      `${formatDuration(end - new Date(s.startedAt))}${s.discountCode ? ` · ${s.discountCode}` : ''}`;
    li.querySelector('.amount').textContent = formatCZK(s.price.totalH);
    li.querySelector('.badge').textContent = t(label);
    if (s.status === 'unpaid') {
      const a = document.createElement('a');
      a.href = `pay.html?code=${encodeURIComponent($('np-code').textContent)}`;
      a.textContent = t('account.payNow');
      li.querySelector('.h-price').append(a);
    }
    list.append(li);
  }
}
