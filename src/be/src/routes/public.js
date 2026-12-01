// Public data: locations with free pods (FR-04) and prices (FR-09)
import { Router } from 'express';
import * as locations from '../repositories/locations.js';
import { getPricing } from '../services/pricing.js';

export const publicRouter = Router();

publicRouter.get('/locations', async (req, res) => {
  res.json(await locations.listWithFreeCounts());
});

publicRouter.get('/pricing', async (req, res) => {
  const { reminderMinutes, ...pricing } = await getPricing();
  res.json(pricing);
});
