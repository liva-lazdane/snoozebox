// Random codes and hashes (crypto = really random, not Math.random()).
import { createHash, randomBytes, randomInt } from 'node:crypto';

// No 0/O/1/I so codes are easy to read and type
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** e.g. "7K3QX9" */
export function randomCode(length) {
  let code = '';
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** 6-digit SMS code, e.g. "042917" */
export const sixDigits = () => String(randomInt(1_000_000)).padStart(6, '0');

/** Long random token for links (password reset) */
export const urlToken = () => randomBytes(32).toString('base64url');

/** SHA-256 – we store only hashes of SMS codes and reset tokens, never the codes themselves */
export const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex');
