// Calls to the real backend (used when USE_MOCK = false in config.js).
// The exact endpoints will be fixed in docs/openapi.yaml in Step 5.
import { ApiError } from './errors.js';

async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'unknown', res.status);
  return data;
}

/** List of locations with how many pods are free. */
export function getLocations() {
  return request('GET', '/api/locations');
}

/** Tariffs, long-stay steps, unit length, max stay. */
export function getPricing() {
  return request('GET', '/api/pricing');
}

/** Send an SMS code to this phone (FR-01). */
export function requestPhoneCode(phone) {
  return request('POST', '/api/nap-passes/phone-code', { phone });
}

/** Check the SMS code and get the NapPass for this phone (new or existing). */
export function verifyPhoneCode(phone, code) {
  return request('POST', '/api/nap-passes/verify', { phone, code });
}

// ---- Accounts ----

/** The signed-in user, or null. */
export async function getMe() {
  try {
    return await request('GET', '/api/auth/me');
  } catch (err) {
    if (err.status === 401) return null;
    throw err;
  }
}

export function signIn(email, password) {
  return request('POST', '/api/auth/sign-in', { email, password });
}

export function signOut() {
  return request('POST', '/api/auth/sign-out');
}

export function signUp(data) {
  return request('POST', '/api/auth/sign-up', data);
}

export function requestPasswordReset(email) {
  return request('POST', '/api/auth/forgot-password', { email });
}

export function resetPassword(token, password) {
  return request('POST', '/api/auth/reset-password', { token, password });
}

export function getMyAccount() {
  return request('GET', '/api/me/account');
}

export function setIsic(isic) {
  return request('PUT', '/api/me/isic', { isic });
}

export function removeIsic() {
  return request('DELETE', '/api/me/isic');
}

// ---- Stays & payment ----

/** NapPass status + its most important stay (FR-02). */
export function lookupNapPass(code) {
  return request('GET', `/api/nap-passes/${encodeURIComponent(code)}/current-session`);
}

/** Price of an unpaid stay with a discount code (FR-03). */
// The NapPass code proves that the stay is yours – the stay id alone is not enough.
export function previewPayment(sessionId, { discountCode = null, napPassCode }) {
  return request('POST', `/api/sessions/${sessionId}/price-preview`, { discountCode, napPassCode });
}

/** Pay an unpaid stay (FR-03, BR-13). */
export function paySession(sessionId, { discountCode, card, napPassCode }) {
  return request('POST', `/api/sessions/${sessionId}/payment`, { discountCode, card, napPassCode });
}

// ---- Operator (dashboard) ----

export function getPods() {
  return request('GET', '/api/operator/pods');
}

export function setPodState(podId, state) {
  return request('PUT', `/api/operator/pods/${podId}/state`, { state });
}

export function doorAction(podId, action) {
  return request('POST', `/api/operator/pods/${podId}/door`, { action });
}

export function getDoorEvents(podId) {
  return request('GET', `/api/operator/pods/${podId}/door-events`);
}

export function getAllSessions({ locationId = null, status = null } = {}) {
  const q = new URLSearchParams();
  if (locationId) q.set('locationId', locationId);
  if (status) q.set('status', status);
  return request('GET', `/api/operator/sessions?${q}`);
}

export function getTariffs() {
  return request('GET', '/api/operator/tariffs');
}

export function saveTariffs(list) {
  return request('PUT', '/api/operator/tariffs', list);
}

export function getSettings() {
  return request('GET', '/api/operator/settings');
}

export function saveSettings(settings) {
  return request('PUT', '/api/operator/settings', settings);
}

export function getDiscounts() {
  return request('GET', '/api/operator/discounts');
}

export function saveDiscount(discount, originalCode = null) {
  return originalCode
    ? request('PUT', `/api/operator/discounts/${encodeURIComponent(originalCode)}`, discount)
    : request('POST', '/api/operator/discounts', discount);
}

export function deleteDiscount(code) {
  return request('DELETE', `/api/operator/discounts/${encodeURIComponent(code)}`);
}

export function getStudents() {
  return request('GET', '/api/operator/students');
}

export function removeStudent(userId) {
  return request('DELETE', `/api/operator/students/${userId}`);
}

// ---- Pod terminal ----

export function getTerminalPod(podId) {
  return request('GET', `/api/terminal/pods/${podId}`);
}

export function terminalEnter(podId, napPassCode) {
  return request('POST', `/api/terminal/pods/${podId}/enter`, { napPassCode });
}

export function terminalExit(podId) {
  return request('POST', `/api/terminal/pods/${podId}/exit`);
}

// ---- Reservations (bonus) ----

export function getMyReservations() {
  return request('GET', '/api/me/reservations');
}

export function createReservation({ locationId, startsAt, card }) {
  return request('POST', '/api/me/reservations', { locationId, startsAt, card });
}

export function cancelReservation(id) {
  return request('DELETE', `/api/me/reservations/${id}`);
}

export function getAllReservations() {
  return request('GET', '/api/operator/reservations');
}
