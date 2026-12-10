// /api/nap-passes/... – SMS code and NapPass for guests (FR-01)
import { Router } from 'express';
import { config } from '../config.js';
import { rateLimit } from '../middleware/rate-limit.js';
import * as phoneService from '../services/phone.js';
import * as napPassService from '../services/nap-passes.js';
import * as sessionService from '../services/sessions.js';

export const napPassRouter = Router();
const limit = rateLimit({ max: config.rateLimitMax, name: 'sms' });
// Look-ups have their own limit: without it, codes could be guessed one after another (NFR-05).
// Every request counts – also "not found" answers, because those are exactly the guesses.
const lookupLimit = rateLimit({ max: config.lookupRateLimitMax, name: 'lookup' });

napPassRouter.post('/phone-code', limit, async (req, res) => {
  res.json(await phoneService.requestCode(req.body?.phone));
});

napPassRouter.post('/verify', limit, async (req, res) => {
  res.json(await napPassService.verifyPhoneAndGetNapPass(req.body?.phone, req.body?.code));
});

// FR-02: NapPass status + its most important stay
napPassRouter.get('/:code/current-session', lookupLimit, async (req, res) => {
  res.json(await sessionService.lookupNapPass(req.params.code));
});
