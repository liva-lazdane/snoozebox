// /api/terminal/pods/:id/... – the pod terminal (FR-30 to FR-34).
// Allowed: an operator (virtual terminal in the browser) or the hardware with X-Terminal-Key.
import { Router } from 'express';
import { requireTerminal } from '../middleware/auth.js';
import * as pods from '../services/pods.js';

export const terminalRouter = Router();
terminalRouter.use(requireTerminal);

terminalRouter.get('/pods/:id', async (req, res) => res.json(await pods.getTerminalPod(req.params.id)));
terminalRouter.post('/pods/:id/enter', async (req, res) => res.json(await pods.enter(req.params.id, req.body?.napPassCode)));
terminalRouter.post('/pods/:id/exit', async (req, res) => res.json(await pods.exit(req.params.id)));
