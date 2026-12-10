// Accounts, SMS codes, NapPass (FR-01, FR-05 to FR-07, BR-16)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser, NAPPER } from '../helpers.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());

const newPhone = () => `+4207${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

async function napPassFor(b, phone) {
  const sms = await b.post('/api/nap-passes/phone-code', { phone });
  return b.post('/api/nap-passes/verify', { phone, code: sms.data.demoCode });
}

test('health: backend and database are up', async () => {
  const r = await browser(app.base).get('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.db, 'ok');
});

test('SECURITY: the backend database user can work with rows, but cannot change or drop tables', async () => {
  const { rows } = await app.sql('SELECT current_user AS u');
  assert.notEqual(rows[0].u, 'snoozebox', 'must not be the database admin');
  await app.sql('SELECT count(*) FROM users');                                  // read: allowed
  const refused = async (sql) => {
    await assert.rejects(app.sql(sql), (err) => ['42501', '42P01'].includes(err.code) || /must be owner|permission denied/.test(err.message));
  };
  await refused('DROP TABLE payments');
  await refused('ALTER TABLE users ADD COLUMN hacked text');
  await refused('CREATE TABLE hacked (id int)');
  await refused('TRUNCATE sessions');
});

test('sign-in: wrong password and unknown e-mail give the SAME error', async () => {
  const b = browser(app.base);
  const wrong = await b.signIn(NAPPER, 'wrong');
  const unknown = await b.signIn('nobody@example.cz', '123456');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.data, unknown.data);
  assert.deepEqual(wrong.data, { error: 'invalid_credentials' });
});

test('sign-in sets a safe cookie; sign-out removes it', async () => {
  const b = browser(app.base);
  const r = await b.signIn('NAPPER@snoozebox.local');          // e-mail is not case-sensitive
  assert.equal(r.status, 200);
  assert.equal(r.data.role, 'napper');
  assert.equal(r.data.password_hash, undefined, 'never send the hash');
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
  assert.equal((await b.get('/api/auth/me')).status, 200);
  await b.post('/api/auth/sign-out');
  assert.equal((await b.get('/api/auth/me')).status, 401);
});

test('a forged login cookie is refused', async () => {
  const fake = Buffer.from(JSON.stringify({ sub: 2, role: 'operator', exp: 9999999999 })).toString('base64url');
  const r = await browser(app.base).get('/api/auth/me', { Cookie: `sid=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${fake}.xyz` });
  assert.equal(r.status, 401);
});

test('FR-01 / BR-16: SMS code → NapPass; same phone gets the same NapPass; a code works once', async () => {
  const b = browser(app.base);
  const phone = newPhone();
  assert.equal((await b.post('/api/nap-passes/phone-code', { phone: '777' })).status, 400);
  const sms = await b.post('/api/nap-passes/phone-code', { phone });
  assert.match(sms.data.demoCode, /^\d{6}$/);
  assert.equal((await b.post('/api/nap-passes/verify', { phone, code: sms.data.demoCode === '000000' ? '111111' : '000000' })).data.error, 'code_invalid');
  const first = await b.post('/api/nap-passes/verify', { phone, code: sms.data.demoCode });
  assert.equal(first.data.existing, false);
  assert.match(first.data.napPass.code, /^NP-[A-Z0-9]{6}$/);
  assert.equal((await b.post('/api/nap-passes/verify', { phone, code: sms.data.demoCode })).status, 400, 'code used twice');
  const again = await napPassFor(b, phone);
  assert.equal(again.data.existing, true);
  assert.equal(again.data.napPass.code, first.data.napPass.code);
});

test('max. 3 SMS per phone number in 10 minutes', async () => {
  const b = browser(app.base);
  const phone = newPhone();
  for (let i = 0; i < 3; i++) assert.equal((await b.post('/api/nap-passes/phone-code', { phone })).status, 200);
  assert.equal((await b.post('/api/nap-passes/phone-code', { phone })).status, 429);
});

test('FR-05: sign-up moves the guest NapPass into the account', async () => {
  const b = browser(app.base);
  const phone = newPhone();
  const guest = await napPassFor(b, phone);
  const sms = await b.post('/api/nap-passes/phone-code', { phone });
  const r = await b.post('/api/auth/sign-up', {
    name: 'Jakub Svoboda', email: 'Jakub@Example.cz', password: 'dlouheheslo', phone, code: sms.data.demoCode,
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.napPassMoved, true);
  assert.equal(r.data.user.email, 'jakub@example.cz');
  const account = await b.get('/api/me/account');
  assert.equal(account.data.napPass.code, guest.data.napPass.code);
});

test('sign-up rules: e-mail taken, phone taken (BR-16), short password', async () => {
  const b = browser(app.base);
  const base = { name: 'X', email: 'x@example.cz', password: 'dlouheheslo', phone: newPhone(), code: '123456' };
  assert.equal((await b.post('/api/auth/sign-up', { ...base, email: NAPPER })).data.error, 'email_taken');
  assert.equal((await b.post('/api/auth/sign-up', { ...base, phone: '+420777111222' })).data.error, 'phone_taken');
  assert.equal((await b.post('/api/auth/sign-up', { ...base, password: 'short' })).data.error, 'password_too_short');
});

test('FR-07: reset link works once; same answer for unknown e-mails', async () => {
  const b = browser(app.base);
  const unknown = await b.post('/api/auth/forgot-password', { email: 'nobody@example.cz' });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.data.sent, true);
  const r = await b.post('/api/auth/forgot-password', { email: NAPPER });
  const token = r.data.demoLink.split('token=')[1];
  assert.equal((await b.post('/api/auth/reset-password', { token, password: 'noveheslo22' })).status, 200);
  assert.equal((await b.post('/api/auth/reset-password', { token, password: 'jineheslo33' })).data.error, 'token_invalid');
  assert.equal((await b.signIn(NAPPER, '123456')).status, 401);
  assert.equal((await b.signIn(NAPPER, 'noveheslo22')).status, 200);
});
