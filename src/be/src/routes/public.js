// Public data: locations with free pods (FR-04) and prices (FR-09)
import { Router } from 'express';
import { getPricing } from '../services/pricing.js';
import { publicLocations } from '../services/pods.js';

export const publicRouter = Router();

publicRouter.get('/locations', async (req, res) => {
  res.json(await publicLocations());
});

publicRouter.get('/pricing', async (req, res) => {
  const { reminderMinutes, ...pricing } = await getPricing();
  res.json(pricing);
});
