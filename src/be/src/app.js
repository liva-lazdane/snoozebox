// The Express app: which URL does what.
// (Kept separate from server.js so tests can use the app without starting a server.)
import express from 'express';
import { pool } from './db.js';

export const app = express();
app.use(express.json());

// GET /api/health – "are you alive?" Checks the backend AND the database.
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT now() AS time, (SELECT value FROM app_info WHERE key = 'schema_version') AS schema"
    );
    res.json({ status: 'ok', db: 'ok', schema: result.rows[0].schema, time: result.rows[0].time });
  } catch (err) {
    console.error('Health check: database not reachable –', err.message);
    res.status(503).json({ status: 'error', db: 'unreachable' });
  }
});

// Any other /api/... URL that does not exist
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));
