// GET /api/health – "are you alive?" Checks the backend AND the database.
import { Router } from 'express';
import { pool } from '../db.js';

export const healthRouter = Router();

healthRouter.get('/health', async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT now() AS time, (SELECT value FROM app_info WHERE key = 'schema_version') AS schema",
    );
    res.json({ status: 'ok', db: 'ok', schema: rows[0].schema, time: rows[0].time });
  } catch (err) {
    console.error('Health check: database not reachable –', err.message);
    res.status(503).json({ error: 'database_unreachable' });
  }
});
