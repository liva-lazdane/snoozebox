// Test helpers: a fresh TEST database + the backend on a random port.
// Needs Docker running (the PostgreSQL container); uses docker/.env for the password.
// Your demo database "snoozebox" is never touched – tests use "snoozebox_test".
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));   // project folder
const TEST_DB = 'snoozebox_test';

function readDotEnv() {
  const text = readFileSync(`${ROOT}docker/.env`, 'utf8');
  return Object.fromEntries(text.split(/\r?\n/)
    .filter((l) => /^\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
}

function dbUrl(env, database) {
  const host = process.env.TEST_DB_HOST ?? '127.0.0.1';
  return `postgres://${env.POSTGRES_USER}:${encodeURIComponent(env.POSTGRES_PASSWORD)}@${host}:5432/${database}`;
}

/** Drop + create the test database and run the same SQL files Docker uses (tables + demo data). */
async function freshDatabase(env) {
  const admin = new pg.Client({ connectionString: dbUrl(env, env.POSTGRES_DB) });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const db = new pg.Client({ connectionString: dbUrl(env, TEST_DB) });
  await db.connect();
  for (const file of ['001_init.sql', '002_demo_data.sql', '003_reservations.sql']) {
    await db.query(readFileSync(`${ROOT}docker/postgres/initdb/${file}`, 'utf8'));
  }
  // Same rights as docker/postgres/initdb/004_app_user.sh: the limited user may only work with ROWS.
  // (The user itself exists once per PostgreSQL server – it was created on the first docker start.)
  const appUser = pg.escapeIdentifier(env.APP_DB_USER);
  await db.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ${pg.escapeLiteral(env.APP_DB_USER)}) THEN
      CREATE ROLE ${appUser} LOGIN PASSWORD ${pg.escapeLiteral(env.APP_DB_PASSWORD)};
    END IF; END $$`);
  await db.query(`GRANT CONNECT ON DATABASE ${TEST_DB} TO ${appUser}`);
  await db.query(`GRANT USAGE ON SCHEMA public TO ${appUser}`);
  await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appUser}`);
  await db.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${appUser}`);
  await db.end();
}

/** Connection string of the LIMITED user (what the backend uses) */
function appDbUrl(env, database) {
  const host = process.env.TEST_DB_HOST ?? '127.0.0.1';
  return `postgres://${env.APP_DB_USER}:${encodeURIComponent(env.APP_DB_PASSWORD)}@${host}:5432/${database}`;
}

/**
 * Start the backend for a test file.
 * Returns { base, sql, close } – base = "http://127.0.0.1:<port>".
 */
export async function startApp(overrides = {}) {
  const env = readDotEnv();
  await freshDatabase(env);
  Object.assign(process.env, {
    DATABASE_URL: appDbUrl(env, TEST_DB),   // like in Docker: the backend runs as the limited user
    JWT_SECRET: 'test-jwt-secret',
    TERMINAL_API_KEY: 'test-terminal-key',
    DEV_SHOW_CODES: 'true',
    RATE_LIMIT_MAX: '1000',          // high, so normal tests are not blocked (limits have their own tests)
    LOOKUP_RATE_LIMIT_MAX: '1000',
  }, overrides);                     // a test file can set its own values, e.g. a low limit
  // import AFTER the environment is set (config.js reads it once)
  const { app } = await import('../src/app.js');
  const { pool } = await import('../src/db.js');
  const server = app.listen(0);
  await once(server, 'listening');
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    sql: (text, params) => pool.query(text, params),   // runs as the limited user, like the backend
    async close() {
      server.close();
      await pool.end();
    },
  };
}

/** A small "browser": remembers the login cookie between calls. */
export function browser(base) {
  let cookie = '';
  async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0].endsWith('=') ? '' : setCookie.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null), setCookie };
  }
  return {
    call,
    get: (path, headers) => call('GET', path, undefined, headers),
    post: (path, body, headers) => call('POST', path, body ?? {}, headers),
    put: (path, body) => call('PUT', path, body),
    del: (path) => call('DELETE', path),
    signIn: (email, password = '123456') => call('POST', '/api/auth/sign-in', { email, password }),
  };
}

export const NAPPER = 'napper@snoozebox.local';
export const OPERATOR = 'operator@snoozebox.local';
export const CARD = { number: '4111 1111 1111 1111', expiry: '12/39', cvc: '123' };
