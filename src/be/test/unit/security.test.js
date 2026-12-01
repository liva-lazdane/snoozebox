// Security helpers: password hashing, login token, rate limit (ADR-07, NFR-05).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';
import { signToken, verifyToken } from '../../src/lib/token.js';
import { rateLimit } from '../../src/middleware/rate-limit.js';

test('password: hash is not the password, salt makes every hash different', async () => {
  const a = await hashPassword('tajneheslo');
  const b = await hashPassword('tajneheslo');
  assert.ok(a.startsWith('scrypt$'));
  assert.ok(!a.includes('tajneheslo'));
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('tajneheslo', a), true);
  assert.equal(await verifyPassword('tajneheslo2', a), false);
  assert.equal(await verifyPassword('x', 'not-a-hash'), false);
});

test('token: valid, changed, wrong secret, expired', () => {
  const token = signToken({ sub: 1, role: 'napper' }, 'secret', 60);
  assert.equal(verifyToken(token, 'secret').sub, 1);

  // someone changes the role to "operator" in the middle part → signature no longer matches
  const [h, body, sig] = token.split('.');
  const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), role: 'operator' })).toString('base64url');
  assert.equal(verifyToken(`${h}.${changed}.${sig}`, 'secret'), null);

  assert.equal(verifyToken(token, 'other-secret'), null);
  assert.equal(verifyToken(signToken({ sub: 1 }, 'secret', -10), 'secret'), null);
  assert.equal(verifyToken('garbage', 'secret'), null);
  assert.equal(verifyToken(undefined, 'secret'), null);
});

test('rate limit: blocks after max requests from the same IP', () => {
  const limit = rateLimit({ max: 2, name: 'unit-test' });
  const results = [];
  const res = { setHeader() {} };
  for (let i = 0; i < 3; i++) limit({ ip: '1.2.3.4' }, res, (err) => results.push(err?.status ?? 'ok'));
  limit({ ip: '5.6.7.8' }, res, (err) => results.push(err?.status ?? 'ok'));   // another IP is not affected
  assert.deepEqual(results, ['ok', 'ok', 429, 'ok']);
});
