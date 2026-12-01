// Connection to PostgreSQL.
import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

/**
 * Run several queries as ONE transaction: either all of them are saved, or none.
 * Example: creating an account AND its NapPass must happen together.
 *   await withTransaction(async (client) => { await client.query(...); await client.query(...); });
 */
export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
