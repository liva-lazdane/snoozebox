// Login token = a small signed JWT (HS256), written with Node's crypto (ADR-07).
// The server signs { sub: userId, role, exp } with JWT_SECRET. Nobody can change the token
// without knowing the secret – the signature would no longer match.
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64url = (data) => Buffer.from(data).toString('base64url');
const HEADER = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

function signature(content, secret) {
  return createHmac('sha256', secret).update(content).digest('base64url');
}

export function signToken(payload, secret, expiresInSeconds) {
  const body = b64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + expiresInSeconds }));
  return `${HEADER}.${body}.${signature(`${HEADER}.${body}`, secret)}`;
}

/** Returns the payload, or null if the token is broken, changed or expired. */
export function verifyToken(token, secret) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3 || parts[0] !== HEADER) return null;
  const expected = Buffer.from(signature(`${parts[0]}.${parts[1]}`, secret));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}
