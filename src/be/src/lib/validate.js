// Input checks. The browser checks too, but the server must never trust the browser.
import { badRequest } from './errors.js';

export const PHONE_RE = /^\+[1-9]\d{7,14}$/;               // E.164, e.g. +420777123456
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NAPPASS_RE = /^NP-[A-Z0-9]{6}$/;
export const ISIC_RE = /^[A-Z]\d{12}[A-Z]$/;                // BR-17: letter + 12 digits + letter
export const MIN_PASSWORD = 8;

export function phone(value) {
  const p = String(value ?? '');
  if (!PHONE_RE.test(p)) throw badRequest('phone_invalid');
  return p;
}

export function email(value) {
  const e = String(value ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(e) || e.length > 200) throw badRequest('email_invalid');
  return e;
}

export function password(value) {
  const p = String(value ?? '');
  if (p.length < MIN_PASSWORD) throw badRequest('password_too_short');
  if (p.length > 200) throw badRequest('password_too_long');
  return p;
}

export function name(value) {
  const n = String(value ?? '').trim();
  if (!n) throw badRequest('name_required');
  return n.slice(0, 100);
}

export function smsCode(value) {
  const c = String(value ?? '').trim();
  if (!/^\d{6}$/.test(c)) throw badRequest('code_invalid');
  return c;
}

export function napPassCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

export function isic(value) {
  const i = String(value ?? '').replace(/\s/g, '').toUpperCase();
  if (!ISIC_RE.test(i)) throw badRequest('isic_invalid');
  return i;
}

export function id(value, code = 'not_found') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(code);
  return n;
}
