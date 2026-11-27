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

  load();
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
    const [badge, label] = STATUS[s.status];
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
