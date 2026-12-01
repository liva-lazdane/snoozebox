// The Express app: which URL goes where.
// (Kept separate from server.js so tests can use the app without starting a server.)
import express from 'express';
import { loadUser } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './lib/errors.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { napPassRouter } from './routes/nap-passes.js';
import { publicRouter } from './routes/public.js';
import { sessionRouter } from './routes/sessions.js';
import { meRouter } from './routes/me.js';
import { operatorRouter } from './routes/operator.js';
import { terminalRouter } from './routes/terminal.js';

export const app = express();

app.disable('x-powered-by');                // do not tell attackers which server software we use
app.set('trust proxy', 1);                  // we run behind nginx → real client IP for the rate limit
app.use(express.json({ limit: '50kb' }));

// A few safe default headers for every answer
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');   // API answers contain personal data – never cache
  next();
});

app.use(loadUser);                          // who is calling? → req.user

app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/nap-passes', napPassRouter);
app.use('/api', publicRouter);
app.use('/api/sessions', sessionRouter);
app.use('/api/me', meRouter);
app.use('/api/operator', operatorRouter);
app.use('/api/terminal', terminalRouter);

// Unknown /api/... address
app.use('/api', (req, res, next) => next(notFound('not_found')));

app.use(errorHandler);
