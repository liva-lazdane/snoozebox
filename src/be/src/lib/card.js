// Card payment stub (BR-13): only the FORMAT is checked, nothing is charged.
// Returns the last 4 digits – the only part of a card number we ever store.
import { badRequest } from './errors.js';

export function checkCard(card) {
  const number = String(card?.number ?? '').replace(/\s/g, '');
  if (!/^\d{16}$/.test(number)) throw badRequest('card_number_invalid');
  const m = /^(\d{2})\/(\d{2})$/.exec(String(card?.expiry ?? ''));
  const month = m ? Number(m[1]) : 0;
  if (!m || month < 1 || month > 12) throw badRequest('card_expiry_invalid');
  if (new Date(2000 + Number(m[2]), month, 1) <= new Date()) throw badRequest('card_expired');
  if (!/^\d{3}$/.test(String(card?.cvc ?? ''))) throw badRequest('card_cvc_invalid');
  return number.slice(-4);
}
