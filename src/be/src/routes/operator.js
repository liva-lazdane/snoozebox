// /api/operator/... – dashboard. Operators only (FR-20 to FR-28).
import { Router } from 'express';
import { requireOperator } from '../middleware/auth.js';
import * as pods from '../services/pods.js';
import * as admin from '../services/admin.js';
import * as reservations from '../services/reservations.js';

export const operatorRouter = Router();
operatorRouter.use(requireOperator);   // every route below: signed in AND role = operator

// Live pod map
operatorRouter.get('/pods', async (req, res) => res.json(await pods.getPodMap()));
operatorRouter.put('/pods/:id/state', async (req, res) => res.json(await pods.setPodState(req.params.id, req.body?.state)));
operatorRouter.post('/pods/:id/door', async (req, res) => res.json(await pods.doorAction(req.params.id, req.body?.action, req.user)));
operatorRouter.get('/pods/:id/door-events', async (req, res) => res.json(await pods.getDoorEvents(req.params.id)));

// All stays
operatorRouter.get('/sessions', async (req, res) => res.json(await admin.listSessions(req.query)));

// Prices
operatorRouter.get('/tariffs', async (req, res) => res.json(await admin.getTariffs()));
operatorRouter.put('/tariffs', async (req, res) => res.json(await admin.saveTariffs(req.body)));
operatorRouter.get('/settings', async (req, res) => res.json(await admin.getSettings()));
operatorRouter.put('/settings', async (req, res) => res.json(await admin.saveSettings(req.body)));

// Discount codes
operatorRouter.get('/discounts', async (req, res) => res.json(await admin.listDiscounts()));
operatorRouter.post('/discounts', async (req, res) => res.status(201).json(await admin.createDiscount(req.body)));
operatorRouter.put('/discounts/:code', async (req, res) => res.json(await admin.updateDiscount(req.params.code, req.body)));
operatorRouter.delete('/discounts/:code', async (req, res) => {
  await admin.deleteDiscount(req.params.code);
  res.json({ ok: true });
});

// Reservations (bonus FR-43)
operatorRouter.get('/reservations', async (req, res) => res.json(await reservations.listForOperator()));

// Students
operatorRouter.get('/students', async (req, res) => res.json(await admin.listStudents()));
operatorRouter.delete('/students/:userId', async (req, res) => {
  await admin.removeStudent(req.params.userId);
  res.json({ ok: true });
});
