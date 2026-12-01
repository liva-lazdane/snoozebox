// /api/sessions/:id/... – discount preview and card payment (FR-03)
import { Router } from 'express';
import { config } from '../config.js';
import { rateLimit } from '../middleware/rate-limit.js';
import * as service from '../services/sessions.js';

export const sessionRouter = Router();
// Limit guessing of discount codes and card data
const limit = rateLimit({ max: config.rateLimitMax * 3, name: 'payment' });

sessionRouter.post('/:id/price-preview', limit, async (req, res) => {
  res.json(await service.previewPayment(req.params.id, req.body?.discountCode));
});

sessionRouter.post('/:id/payment', limit, async (req, res) => {
  res.json(await service.paySession(req.params.id, req.body ?? {}));
});
