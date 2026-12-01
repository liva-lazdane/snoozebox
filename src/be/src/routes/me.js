// /api/me/... – my account and ISIC (FR-10 to FR-14). Signed-in users only.
import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import * as account from '../services/account.js';

export const meRouter = Router();
meRouter.use(requireUser);

meRouter.get('/account', async (req, res) => {
  res.json(await account.getMyAccount(req.user));
});

meRouter.put('/isic', async (req, res) => {
  res.json(await account.setIsic(req.user, req.body?.isic));
});

meRouter.delete('/isic', async (req, res) => {
  res.json(await account.removeIsic(req.user));
});
