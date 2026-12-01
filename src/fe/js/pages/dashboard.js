// Logic for dashboard.html – operator only (FR-20 to FR-28)
import { initI18n, t } from '../i18n.js';
import { defineComponents, getCurrentUser } from '../components.js';
import { api, isMock } from '../api.js';
import { formatCZK, formatDate, formatTime, formatDuration, errorMessage, showToast } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('dash.pageTitle');

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 5000;   // live map polling (ADR-09)
const user = getCurrentUser();

/** A text-safe helper: creates an element with text (never HTML from data) */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const STATE_ICON = { free: '✓', occupied: '🌙', cleaning: '🧹', out_of_order: '⚠' };
const stateText = (state) => t(`dash.state.${state}`);

// ============================================================================
function start() {
  // ---- clock ----
  const tick = () => { $('clock').textContent = formatTime(new Date()); };
  tick();
  setInterval(tick, 10_000);

  // ---- tabs (remembered in the address: dashboard.html#prices) ----
  const loaders = {
    map: loadMap, sessions: loadSessions, prices: loadPrices, discounts: loadDiscounts,
    reservations: loadReservations, students: loadStudents,
  };
  function openTab(name) {
    if (!loaders[name]) name = 'map';
    document.querySelectorAll('[role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    document.querySelectorAll('[role=tabpanel]').forEach((p) => { p.hidden = p.id !== `panel-${name}`; });
    history.replaceState(null, '', `#${name}`);
    loaders[name]();
  }
  document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
  openTab(location.hash.slice(1));
  // a link like dashboard.html#reservations while already on the dashboard
  window.addEventListener('hashchange', () => openTab(location.hash.slice(1)));

  // live map refresh every 5 s while that tab is open
  setInterval(() => { if (!$('panel-map').hidden) loadMap(); }, REFRESH_MS);

  setupPodDialog();
  setupPricesTab();
  setupDiscountDialog();
  setupSessionFilters();

  if (isMock) {
    $('demo-reset').hidden = false;
    $('demo-reset').addEventListener('click', () => { api.resetMockPayments(); showToast(t('dash.demoResetDone')); loadMap(); });
  }
}

// ============================================================================
// 1. Live map
// ============================================================================
let mapData = null;

async function loadMap() {
  try {
    mapData = await api.getPods();
  } catch (err) {
    $('map-updated').textContent = errorMessage(err);
    return;
  }
  const all = mapData.locations.flatMap((l) => l.pods);
  const overstays = all.filter((p) => p.session?.overstay);

  // summary chips
  const counts = { free: 0, occupied: 0, cleaning: 0, out_of_order: 0 };
  all.forEach((p) => { counts[p.state]++; });
  $('summary').replaceChildren(
    ...Object.entries(counts).map(([state, n]) => {
      const box = el('div', `sum ${state}`);
      box.append(el('strong', '', String(n)), el('span', '', `${STATE_ICON[state]} ${stateText(state)}`));
      return box;
    }),
    (() => {
      const box = el('div', `sum overstay${overstays.length ? ' has' : ''}`);
      box.append(el('strong', '', String(overstays.length)), el('span', '', `⏰ ${t('dash.state.overstay')}`));
      return box;
    })(),
  );

  // overstay alert (BR-14)
  const bar = $('overstay-bar');
  bar.hidden = overstays.length === 0;
  if (overstays.length) {
    bar.replaceChildren(el('span', '', `⏰ ${t('dash.overstayAlert', { n: overstays.length })} ${overstays
      .map((p) => `${p.locationName} ${p.label} (${formatDuration(p.session.minutes * 60_000)})`).join(', ')}`));
    const btn = el('button', 'btn btn-danger btn-sm', t('dash.show'));
    btn.addEventListener('click', () => openPod(overstays[0].id));
    bar.append(btn);
  }

  // pods per location
  $('map').replaceChildren(...mapData.locations.map((loc) => {
    const block = el('section', 'loc-block');
    const free = loc.pods.filter((p) => p.state === 'free').length;
    block.append(el('h2', '', loc.name), el('p', 'muted', `${loc.city} · ${t('home.freeOf', { free, total: loc.pods.length })}`));
    const grid = el('div', 'pods');
    for (const pod of loc.pods) {
      const over = pod.session?.overstay;
      const b = el('button', `pod ${pod.state}${over ? ' overstay' : ''}${pod.reserved ? ' reserved' : ''}`);
      b.type = 'button';
      const stateLabel = over ? `⏰ ${t('dash.state.overstay')}`
        : pod.reserved ? `📌 ${t('res.podReserved')}` : `${STATE_ICON[pod.state]} ${stateText(pod.state)}`;
      b.append(
        el('span', 'pod-label', pod.label),
        el('span', 'pod-state', stateLabel),
        el('span', 'pod-sub', pod.session
          ? formatDuration(pod.session.minutes * 60_000)
          : t('dash.since', { time: formatTime(pod.stateChangedAt) })),
      );
      if (pod.door === 'open') b.append(el('span', 'pod-door', t('dash.doorOpenShort')));
      b.setAttribute('aria-label', `${loc.name} ${pod.label}: ${over ? t('dash.state.overstay') : stateText(pod.state)}`);
      b.addEventListener('click', () => openPod(pod.id));
      grid.append(b);
    }
    block.append(grid);
    return block;
  }));
  $('map-updated').textContent = t('home.updated', { time: formatTime(new Date()) });

  // keep an open pod dialog up to date
  if ($('pod-dialog').open && openPodId) renderPod();
}

// ---- Pod dialog: details + actions (FR-24 to FR-26) ----
let openPodId = null;
const findPod = (id) => mapData?.locations.flatMap((l) => l.pods).find((p) => p.id === id);

function setupPodDialog() {
  const dialog = $('pod-dialog');
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { openPodId = null; });
  $('door-open').addEventListener('click', () => podAction(() => api.doorAction(openPodId, 'open'), 'dash.doneDoorOpen'));
  $('door-close').addEventListener('click', () => podAction(() => api.doorAction(openPodId, 'close'), 'dash.doneDoorClose'));
}

function openPod(id) {
  openPodId = id;
  $('pod-error').textContent = '';
  renderPod();
  if (!$('pod-dialog').open) $('pod-dialog').showModal();
}

async function renderPod() {
  const pod = findPod(openPodId);
  if (!pod) return;
  const s = pod.session;
  $('pod-location').textContent = pod.locationName;
  $('pod-title').textContent = `${t('pay.pod')} ${pod.label} · ${s?.overstay ? t('dash.state.overstay') : stateText(pod.state)}`;

  const info = el('ul', 'info-lines');
  const line = (label, value) => { const li = el('li'); li.append(el('span', '', label), el('span', '', value)); info.append(li); };
  line(t('dash.stateSince'), `${formatDate(pod.stateChangedAt)} ${formatTime(pod.stateChangedAt)}`);
  if (s) {
    line('NapPass', s.napPassCode);
    line(t('dash.inside'), formatDuration(s.minutes * 60_000));
    line(t('pay.runningTotal'), formatCZK(s.price.totalH));
  }
  const infoBox = $('pod-info');
  infoBox.replaceChildren(info);
  if (s?.overstay) infoBox.prepend(el('div', 'status-banner blocked', t('dash.overstayHelp', { h: mapData.maxStayMinutes / 60 })));

  // state buttons – only what is allowed (BR-04, BR-05)
  const actions = $('pod-actions');
  actions.replaceChildren();
  const add = (key, state, cls = 'btn-primary') => {
    const b = el('button', `btn ${cls}`, t(key));
    b.type = 'button';
    b.addEventListener('click', () => podAction(() => api.setPodState(pod.id, state), 'dash.doneState'));
    actions.append(b);
  };
  if (pod.state === 'cleaning') add('dash.markClean', 'free');
  if (pod.state === 'free' || pod.state === 'cleaning') add('dash.setOut', 'out_of_order', 'btn-secondary');
  if (pod.state === 'out_of_order') add('dash.setBack', 'free');
  if (pod.state === 'occupied') actions.append(el('p', 'muted small', t('dash.occupiedNote')));

  $('pod-terminal').href = `terminal.html?pod=${pod.id}`;
  $('pod-door').textContent = `${t('dash.door')}: ${t(pod.door === 'open' ? 'dash.doorIsOpen' : 'dash.doorIsClosed')}`;

  const events = await api.getDoorEvents(pod.id);
  $('pod-events').replaceChildren(...(events.length ? events.map((e) => {
    const li = el('li');
    li.append(el('time', '', `${formatDate(e.at)} ${formatTime(e.at)}`),
      document.createTextNode(`${t(e.action === 'open' ? 'dash.evOpen' : 'dash.evClose')} (${t(`dash.reason.${e.reason}`)}${e.by ? `, ${e.by}` : ''})`));
    return li;
  }) : [el('li', 'muted', t('dash.noEvents'))]));
}

async function podAction(call, doneKey) {
  $('pod-error').textContent = '';
  try {
    await call();
    showToast(t(doneKey));
    await loadMap();
    renderPod();
  } catch (err) {
    $('pod-error').textContent = errorMessage(err);
  }
}

// ============================================================================
// 2. All stays (FR-22)
// ============================================================================
const STATUS = {
  paid: ['badge-free', 'account.stPaid'], free: ['badge-free', 'account.stFree'],
  unpaid: ['badge-alert', 'account.stUnpaid'], open: ['badge-occupied', 'account.stOpen'],
};

async function setupSessionFilters() {
  const data = mapData ?? await api.getPods();
  for (const loc of data.locations) {
    const o = el('option', '', loc.name);
    o.value = loc.id;
    $('f-location').append(o);
  }
  $('f-location').addEventListener('change', loadSessions);
  $('f-status').addEventListener('change', loadSessions);
}

async function loadSessions() {
  const list = await api.getAllSessions({ locationId: $('f-location').value || null, status: $('f-status').value || null });
  const paidSum = list.filter((s) => s.status === 'paid').reduce((sum, s) => sum + s.price.totalH, 0);
  const openSum = list.filter((s) => s.status === 'unpaid').reduce((sum, s) => sum + s.price.totalH, 0);
  $('sessions-sum').textContent = t('dash.sessionsSum', { n: list.length, paid: formatCZK(paidSum), unpaid: formatCZK(openSum) });

  $('sessions-body').replaceChildren(...(list.length ? list.map((s) => {
    const tr = el('tr');
    const [badge, label] = STATUS[s.status];
    const status = el('td');
    status.append(el('span', `badge ${s.overstay ? 'badge-alert' : badge}`, s.overstay ? `⏰ ${t('dash.state.overstay')}` : t(label)));
    tr.append(
      el('td', 'nowrap', `${formatDate(s.startedAt)} ${formatTime(s.startedAt)}`),
      el('td', '', `${s.location} · ${s.pod}`),
      el('td', 'mono', s.napPassCode),
      el('td', 'nowrap', formatDuration(s.minutes * 60_000)),
      el('td', 'num nowrap', `${formatCZK(s.price.totalH)}${s.discountCode ? ` (${s.discountCode})` : ''}`),
      status,
    );
    return tr;
  }) : [(() => { const tr = el('tr'); const td = el('td', 'muted', t('dash.noResults')); td.colSpan = 6; tr.append(td); return tr; })()]));
}

// ============================================================================
// 3. Prices: tariffs (FR-20), long-stay steps + max stay (FR-27)
// ============================================================================
let tariffs = [];
let steps = [];

function setupPricesTab() {
  $('tariff-add').addEventListener('click', () => {
    readTariffs();
    tariffs.push({ id: null, name: '', startsAt: '06:00', endsAt: '22:00', pricePerUnitH: 4000, active: true });
    renderTariffs();
  });
  $('tariffs-save').addEventListener('click', async () => {
    readTariffs();
    $('tariffs-error').textContent = '';
    try {
      tariffs = await api.saveTariffs(tariffs);
      renderTariffs();
      showToast(t('dash.saved'));
    } catch (err) {
      $('tariffs-error').textContent = errorMessage(err);
    }
  });
  $('step-add').addEventListener('click', () => {
    readSteps();
    const last = steps[steps.length - 1];
    steps.push({ fromMinute: (last?.fromMinute ?? 0) + 120, percentOff: Math.min(90, (last?.percentOff ?? 0) + 10) });
    renderSteps();
  });
  $('settings-save').addEventListener('click', async () => {
    readSteps();
    $('settings-error').textContent = '';
    try {
      const saved = await api.saveSettings({ longStaySteps: steps, maxStayMinutes: Math.round(Number($('max-stay').value) * 60) });
      steps = saved.longStaySteps;
      renderSteps();
      showToast(t('dash.saved'));
    } catch (err) {
      $('settings-error').textContent = errorMessage(err);
    }
  });
}

async function loadPrices() {
  const [list, settings] = await Promise.all([api.getTariffs(), api.getSettings()]);
  tariffs = list;
  steps = settings.longStaySteps;
  $('max-stay').value = settings.maxStayMinutes / 60;
  renderTariffs();
  renderSteps();
}

function renderTariffs() {
  $('tariffs-body').replaceChildren(...tariffs.map((tf, i) => {
    const tr = el('tr');
    tr.dataset.index = i;
    tr.innerHTML = `
      <td><input data-k="name" aria-label="${t('dash.colName')}"></td>
      <td><input data-k="startsAt" type="time" step="900" aria-label="${t('dash.colFrom')}"></td>
      <td><input data-k="endsAt" type="time" step="900" aria-label="${t('dash.colTo')}"></td>
      <td><input data-k="price" type="number" min="1" step="1" aria-label="${t('dash.colPerUnit')}"></td>
      <td><input data-k="active" type="checkbox" aria-label="${t('dash.colActive')}"></td>
      <td><div class="row-actions"><button type="button" class="icon-btn danger" data-del>${t('dash.delete')}</button></div></td>`;
    tr.querySelector('[data-k=name]').value = tf.name;
    tr.querySelector('[data-k=startsAt]').value = tf.startsAt;
    tr.querySelector('[data-k=endsAt]').value = tf.endsAt;
    tr.querySelector('[data-k=price]').value = tf.pricePerUnitH / 100;
    tr.querySelector('[data-k=active]').checked = tf.active !== false;
    tr.querySelector('[data-del]').addEventListener('click', () => { readTariffs(); tariffs.splice(i, 1); renderTariffs(); });
    return tr;
  }));
}

function readTariffs() {
  tariffs = [...$('tariffs-body').children].map((tr) => ({
    id: tariffs[tr.dataset.index]?.id ?? null,
    name: tr.querySelector('[data-k=name]').value,
    startsAt: tr.querySelector('[data-k=startsAt]').value,
    endsAt: tr.querySelector('[data-k=endsAt]').value,
    pricePerUnitH: Math.round(Number(tr.querySelector('[data-k=price]').value) * 100),
    active: tr.querySelector('[data-k=active]').checked,
  }));
}

function renderSteps() {
  $('steps-list').replaceChildren(...steps.map((s, i) => {
    const row = el('div', 'step-row');
    row.innerHTML = `
      <div class="field"><label>${t('dash.stepFrom')}</label><input data-k="from" type="number" min="0" step="0.25"></div>
      <div class="field"><label>${t('dash.stepPercent')}</label><input data-k="pct" type="number" min="0" max="90" step="1"></div>
      <button type="button" class="icon-btn danger" data-del>${t('dash.delete')}</button>`;
    row.querySelector('[data-k=from]').value = s.fromMinute / 60;
    row.querySelector('[data-k=pct]').value = s.percentOff;
    row.querySelector('[data-k=from]').disabled = i === 0;   // the first step always starts at 0 h
    row.querySelector('[data-del]').disabled = i === 0;
    row.querySelector('[data-del]').addEventListener('click', () => { readSteps(); steps.splice(i, 1); renderSteps(); });
    return row;
  }));
}

function readSteps() {
  steps = [...$('steps-list').children].map((row) => ({
    fromMinute: Math.round(Number(row.querySelector('[data-k=from]').value) * 60),
    percentOff: Number(row.querySelector('[data-k=pct]').value),
  }));
}

// ============================================================================
// 4. Discount codes (FR-21)
// ============================================================================
let discountList = [];
let editingCode = null;

async function loadDiscounts() {
  discountList = await api.getDiscounts();
  const who = { public: t('account.forEveryone'), students: t('account.forStudents'), assigned: t('dash.audienceAssigned') };
  $('discounts-body').replaceChildren(...discountList.map((d) => {
    const tr = el('tr', d.active ? '' : 'inactive');
    const rules = [d.oncePerNapPass ? t('dash.once') : null, d.validUntil ? t('dash.until', { date: formatDate(`${d.validUntil}T12:00:00Z`) }) : null]
      .filter(Boolean).join(' · ') || '–';
    const whoText = d.audience === 'assigned' ? `${who.assigned}: ${d.assignedEmails.join(', ')}` : who[d.audience];
    const actions = el('td');
    const box = el('div', 'row-actions');
    const edit = el('button', 'icon-btn', t('dash.edit'));
    edit.type = 'button';
    edit.addEventListener('click', () => openDiscount(d));
    const del = el('button', 'icon-btn danger', t('dash.delete'));
    del.type = 'button';
    // Two-step delete: first click asks, second click deletes
    del.addEventListener('click', async () => {
      if (!del.classList.contains('confirm')) {
        del.classList.add('confirm');
        del.textContent = t('dash.reallyDelete');
        setTimeout(() => { del.classList.remove('confirm'); del.textContent = t('dash.delete'); }, 3500);
        return;
      }
      await api.deleteDiscount(d.code);
      showToast(t('dash.deleted', { code: d.code }));
      loadDiscounts();
    });
    box.append(edit, del);
    actions.append(box);
    const codeTd = el('td');
    codeTd.append(el('span', 'code-chip', d.code));
    tr.append(
      codeTd,
      el('td', 'nowrap', d.type === 'percent' ? `−${d.value} %` : `−${formatCZK(d.value)}`),
      el('td', '', whoText),
      el('td', 'small', rules),
      el('td', '', d.active ? '✓' : '–'),
      actions,
    );
    return tr;
  }));
}

function setupDiscountDialog() {
  const dialog = $('discount-dialog');
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  $('discount-new').addEventListener('click', () => openDiscount(null));
  const syncFields = () => {
    $('d-emails-field').hidden = $('d-audience').value !== 'assigned';
    $('d-value-label').textContent = t($('d-type').value === 'percent' ? 'dash.valuePercent' : 'dash.valueCzk');
  };
  $('d-audience').addEventListener('change', syncFields);
  $('d-type').addEventListener('change', syncFields);
  $('discount-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('discount-error').textContent = '';
    const type = $('d-type').value;
    const raw = Number($('d-value').value);
    try {
      await api.saveDiscount({
        code: $('d-code').value,
        type,
        value: type === 'fixed' ? Math.round(raw * 100) : raw,
        audience: $('d-audience').value,
        assignedEmails: $('d-emails').value.split(','),
        validUntil: $('d-until').value || null,
        oncePerNapPass: $('d-once').checked,
        active: $('d-active').checked,
      }, editingCode);
      dialog.close();
      showToast(t('dash.saved'));
      loadDiscounts();
    } catch (err) {
      $('discount-error').textContent = errorMessage(err);
    }
  });
  dialog._sync = syncFields;
}

function openDiscount(d) {
  editingCode = d?.code ?? null;
  $('discount-title').textContent = d ? d.code : t('dash.discountNew');
  $('d-code').value = d?.code ?? '';
  $('d-type').value = d?.type ?? 'percent';
  $('d-value').value = d ? (d.type === 'fixed' ? d.value / 100 : d.value) : '';
  $('d-audience').value = d?.audience ?? 'public';
  $('d-emails').value = d?.assignedEmails?.join(', ') ?? '';
  $('d-until').value = d?.validUntil ?? '';
  $('d-once').checked = d?.oncePerNapPass ?? false;
  $('d-active').checked = d?.active ?? true;
  $('discount-error').textContent = '';
  $('discount-dialog')._sync();
  $('discount-dialog').showModal();
}

// ============================================================================
// Reservations (bonus FR-43)
// ============================================================================
const RES_STATUS = {
  active: ['badge-occupied', 'res.stActive'], used: ['badge-free', 'res.stUsed'],
  cancelled: ['badge-none', 'res.stCancelled'], no_show: ['badge-alert', 'res.stNoShow'], failed: ['badge-out', 'res.stFailed'],
};

async function loadReservations() {
  const list = await api.getAllReservations();
  $('reservations-body').replaceChildren(...(list.length ? list.map((r) => {
    const tr = el('tr');
    const [badge, label] = RES_STATUS[r.status];
    const status = el('td');
    status.append(el('span', `badge ${badge}`, t(label)));
    if (r.status !== 'active' && r.status !== 'used') {
      status.append(el('div', 'small muted', t(r.refunded ? 'res.refundedShort' : 'res.keptShort')));
    }
    tr.append(
      el('td', 'nowrap', `${formatDate(r.startsAt)} ${formatTime(r.startsAt)}`),
      el('td', '', r.locationName),
      el('td', 'mono', r.napPassCode),
      el('td', '', r.userName ?? '–'),
      el('td', 'num nowrap', formatCZK(r.depositH)),
      status,
    );
    return tr;
  }) : [(() => { const tr = el('tr'); const td = el('td', 'muted', t('res.none')); td.colSpan = 6; tr.append(td); return tr; })()]));
}

// ============================================================================
// 5. Students (FR-28)
// ============================================================================
async function loadStudents() {
  const list = await api.getStudents();
  $('students-body').replaceChildren(...(list.length ? list.map((s) => {
    const tr = el('tr');
    const actions = el('td');
    const btn = el('button', 'icon-btn danger', t('dash.removeStudent'));
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      if (!btn.classList.contains('confirm')) {
        btn.classList.add('confirm');
        btn.textContent = t('dash.reallyRemove');
        setTimeout(() => { btn.classList.remove('confirm'); btn.textContent = t('dash.removeStudent'); }, 3500);
        return;
      }
      await api.removeStudent(s.id);
      showToast(t('dash.studentRemoved', { name: s.name }));
      loadStudents();
    });
    const box = el('div', 'row-actions');
    box.append(btn);
    actions.append(box);
    tr.append(el('td', '', s.name), el('td', '', s.email), el('td', 'mono', s.isic), actions);
    return tr;
  }) : [(() => { const tr = el('tr'); const td = el('td', 'muted', t('dash.noStudents')); td.colSpan = 4; tr.append(td); return tr; })()]));
}

// ============================================================================
// Start: only operators may use the dashboard
// ============================================================================
if (!user) {
  location.replace('sign_in.html?flash=signInFirst&next=dashboard.html');
} else if (user.role !== 'operator') {
  document.querySelector('.dash-main').innerHTML =
    `<div class="card"><h2>${t('dash.noAccessTitle')}</h2><p class="muted" style="margin:0">${t('dash.noAccess')}</p></div>`;
  document.querySelector('.tabs').hidden = true;
} else {
  start();
}
