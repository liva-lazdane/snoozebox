// Current prices for calculations and for the price list (FR-09).
import { pool } from '../db.js';
import * as repo from '../repositories/pricing.js';

export async function getPricing(db = pool) {
  const [tariffs, longStaySteps, settings] = await Promise.all([
    repo.listTariffs({ activeOnly: true }, db),
    repo.listLongStaySteps(db),
    repo.getSettings(db),
  ]);
  return {
    unitMinutes: settings.unit_minutes ?? 15,
    maxStayMinutes: settings.max_stay_minutes ?? 720,
    reminderMinutes: settings.reminder_minutes ?? 30,
    tariffs,
    longStaySteps,
  };
}
