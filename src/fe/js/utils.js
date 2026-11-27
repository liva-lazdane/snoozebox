// Small helpers used by many pages.
import { getLang, t } from './i18n.js';

/** API error → friendly text from i18n "errors.<code>" (or a general message) */
export function errorMessage(err) {
  const key = `errors.${err?.code}`;
  const text = t(key);
  return text === key ? t('errors.unknown') : text;
}

/** Adds a "Show / Hide" button to every <div class="pw-wrap"> with a password input inside. */
export function enhancePasswordFields(root = document) {
  root.querySelectorAll('.pw-wrap').forEach((wrap) => {
    const input = wrap.querySelector('input');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-toggle';
    btn.textContent = t('auth.show');
    btn.setAttribute('aria-controls', input.id);
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? t('auth.hide') : t('auth.show');
    });
    wrap.append(btn);
  });
}

/** Only allow redirects to our own pages (e.g. ?next=account.html), never to other websites. */
export function safeNext(fallback) {
  const next = new URLSearchParams(location.search).get('next');
  return next && /^[a-z_]+\.html(\?[\w=&-]*)?$/.test(next) ? next : fallback;
}

/** 5000 haléřů → "50 Kč" (cs) or "50 CZK" (en). Prices are always whole CZK (BR-11). */
export function formatCZK(halere) {
  const lang = getLang();
  const czk = Math.round(halere / 100);
  const number = czk.toLocaleString(lang === 'cs' ? 'cs-CZ' : 'en-GB');
  return lang === 'cs' ? `${number} Kč` : `${number} CZK`;
}

/** Date → "14:05" */
export function formatTime(date) {
  return new Date(date).toLocaleTimeString(getLang() === 'cs' ? 'cs-CZ' : 'en-GB', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague',
  });
}

/** Date → "27. 11. 2026" (cs) or "27 Nov 2026" (en) */
export function formatDate(date) {
  return new Date(date).toLocaleDateString(getLang() === 'cs' ? 'cs-CZ' : 'en-GB', {
    day: 'numeric', month: getLang() === 'cs' ? 'numeric' : 'short', year: 'numeric', timeZone: 'Europe/Prague',
  });
}

/** Milliseconds → "10 h 05 min" or "40 min" */
export function formatDuration(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

/** ?code=NP-123 → getQueryParam('code') === 'NP-123' */
export function getQueryParam(name) {
  return new URLSearchParams(location.search).get(name);
}

/**
 * Clean up what the user typed and return the phone in E.164 format (+420777123456),
 * or null if it is not a valid number. Numbers without a country code are Czech.
 */
export function normalizePhone(input) {
  let phone = String(input).replace(/[\s\-()./]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^\d{9}$/.test(phone)) phone = '+420' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

/** +420777123456 → "+420 777 123 456" */
export function formatPhone(phone) {
  const m = /^\+420(\d{3})(\d{3})(\d{3})$/.exec(phone);
  return m ? `+420 ${m[1]} ${m[2]} ${m[3]}` : phone;
}

/** Short message at the bottom of the screen that disappears by itself. */
export function showToast(message, ms = 4000) {
  let area = document.querySelector('.toast-area');
  if (!area) {
    area = document.createElement('div');
    area.className = 'toast-area';
    area.setAttribute('role', 'status');
    area.setAttribute('aria-live', 'polite');
    document.body.append(area);
  }
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  area.append(toast);
  setTimeout(() => toast.remove(), ms);
}

/** Read and write small values in the browser. Never crashes (private mode etc.). */
export const storage = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  },
};
