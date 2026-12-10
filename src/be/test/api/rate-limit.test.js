// NFR-05: NapPass look-ups are rate limited, so codes cannot be guessed without limit.
// This file starts the backend with a LOW limit (5) to test it quickly.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, browser } from '../helpers.js';

let app;
before(async () => { app = await startApp({ LOOKUP_RATE_LIMIT_MAX: '5' }); });
after(() => app.close());

test('SECURITY: NapPass look-up answers 429 after too many requests from one IP', async () => {
  const b = browser(app.base);
  const ip = { 'X-Forwarded-For': '203.0.113.7' };         // one "attacker" address
  const guesses = ['NP-AAAAAA', 'NP-AAAAAB', 'NP-AAAAAC', 'NP-AAAAAD'];
  for (const code of guesses) {
    assert.equal((await b.get(`/api/nap-passes/${code}/current-session`, ip)).status, 404);   // wrong guesses count too
  }
  assert.equal((await b.get('/api/nap-passes/NP-DEMO01/current-session', ip)).status, 200);  // 5th request still OK

  const blocked = await fetch(`${app.base}/api/nap-passes/NP-DEMO01/current-session`, { headers: ip });
  assert.equal(blocked.status, 429);                                                        // 6th → blocked
  assert.deepEqual(await blocked.json(), { error: 'too_many_attempts' });
  assert.ok(Number(blocked.headers.get('retry-after')) > 0, 'tells the browser when to try again');

  // another visitor (other IP) is not affected
  const other = await b.get('/api/nap-passes/NP-DEMO01/current-session', { 'X-Forwarded-For': '198.51.100.20' });
  assert.equal(other.status, 200);
});
