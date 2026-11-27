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

/** NapPass status + its most important stay (FR-02). */
export function lookupNapPass(code) {
  return request('GET', `/api/nap-passes/${encodeURIComponent(code)}/current-session`);
}

/** Price of an unpaid stay with a discount code (FR-03). */
export function previewPayment(sessionId, discountCode) {
  return request('POST', `/api/sessions/${sessionId}/price-preview`, { discountCode });
}

/** Pay an unpaid stay (FR-03, BR-13). */
export function paySession(sessionId, { discountCode, card }) {
  return request('POST', `/api/sessions/${sessionId}/payment`, { discountCode, card });
}
