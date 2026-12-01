// /api/auth/... – sign up, sign in, sign out, password reset (FR-05 to FR-07)
import { Router } from 'express';
import { config } from '../config.js';
import { signToken } from '../lib/token.js';
import { unauthorized } from '../lib/errors.js';
import { COOKIE_NAME } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import * as auth from '../services/auth.js';

export const authRouter = Router();
const limit = rateLimit({ max: config.rateLimitMax, name: 'auth' });

const COOKIE_OPTIONS = {
  httpOnly: true,                 // JavaScript in the page cannot read it
  sameSite: 'lax',                // not sent when another website posts to us
  secure: config.cookieSecure,    // HTTPS only (when the site runs on HTTPS)
  path: '/',
};

function setLoginCookie(res, user) {
  const token = signToken({ sub: user.id, role: user.role }, config.jwtSecret, config.sessionDays * 86400);
  res.cookie(COOKIE_NAME, token, { ...COOKIE_OPTIONS, maxAge: config.sessionDays * 86400 * 1000 });
}

authRouter.get('/me', (req, res) => {
  if (!req.user) throw unauthorized();
  res.json(auth.publicUser(req.user));
});

authRouter.post('/sign-in', limit, async (req, res) => {
  const user = await auth.signIn(req.body?.email, req.body?.password);
  setLoginCookie(res, user);
  res.json(auth.publicUser(user));
});

authRouter.post('/sign-out', (req, res) => {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
  res.json({ ok: true });
});

authRouter.post('/sign-up', limit, async (req, res) => {
  const { user, napPassMoved } = await auth.signUp(req.body ?? {});
  setLoginCookie(res, user);
  res.status(201).json({ user: auth.publicUser(user), napPassMoved });
});

authRouter.post('/forgot-password', limit, async (req, res) => {
  res.json(await auth.requestPasswordReset(req.body?.email));
});

authRouter.post('/reset-password', limit, async (req, res) => {
  await auth.resetPassword(req.body?.token, req.body?.password);
  res.json({ ok: true });
});
