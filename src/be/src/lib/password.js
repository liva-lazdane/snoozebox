// Password hashing with scrypt (built into Node.js) – ADR-07, NFR-05.
// Stored format:  scrypt$N$r$p$<salt base64>$<hash base64>
// A hash cannot be turned back into the password. Each password gets its own random salt,
// so two people with the same password still have different hashes.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const PARAMS = { N: 16384, r: 8, p: 1 };   // cost settings: slow on purpose for attackers
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p),
  });
  // timingSafeEqual: comparing takes the same time whether 1 or 60 bytes match (no timing hints)
  return timingSafeEqual(actual, expected);
}

/** A hash of a random password – used to make "unknown e-mail" take as long as "wrong password". */
export const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));
