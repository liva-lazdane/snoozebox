// Who is calling? (ADR-07, ADR-08)
//  - loadUser:        reads the "sid" cookie on EVERY request and sets req.user (or null)
//  - requireUser:     only signed-in users
//  - requireOperator: only operators (dashboard)
//  - requireTerminal: operator (virtual terminal) OR the terminal hardware key (FR-34)
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { verifyToken } from '../lib/token.js';
import { unauthorized, forbidden } from '../lib/errors.js';
import * as users from '../repositories/users.js';

export const COOKIE_NAME = 'sid';

function readCookie(req, name) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export async function loadUser(req, res, next) {
  req.user = null;
  const payload = verifyToken(readCookie(req, COOKIE_NAME), config.jwtSecret);
  if (payload) {
    // Load the user fresh from the database: a deleted account or changed role counts immediately
    req.user = await users.findById(payload.sub);
  }
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireOperator(req, res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'operator') return next(forbidden());
  next();
}

function terminalKeyOk(given) {
  if (!given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(config.terminalApiKey);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireTerminal(req, res, next) {
  if (terminalKeyOk(req.get('X-Terminal-Key'))) return next();
  return requireOperator(req, res, next);
}
