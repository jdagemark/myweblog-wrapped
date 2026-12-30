// Logins are tested with a fake myWebLog only. Real failed checks can block the club's token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loginLimits, WINDOW_MS, PER_ADDRESS, ALL_TOGETHER } from '../server/login-limits.mjs';
import { client } from '../server/myweblog.mjs';

function fake(answer) {
  const calls = { checks: 0 };
  const fetchImpl = async url => {
    if (url.endsWith('/oauth/token')) return Response.json({ access_token: 'x', expires_in: 3600 });
    calls.checks++;
    return answer();
  };
  return { calls, api: client({ token: 'a', clientId: 'b', fetchImpl }) };
}

test('right logins never use up the limit', () => {
  const l = loginLimits(() => 0);
  for (let i = 0; i < 100; i++) l.start('wifi', `member${i}`).forget();
  assert.ok(l.start('wifi', 'next'));
});

test('failed logins stop one address, and then open again', () => {
  let t = 0;
  const l = loginLimits(() => t);
  for (let i = 0; i < PER_ADDRESS; i++) assert.ok(l.start('a', `u${i}`));
  assert.equal(l.start('a', 'x'), null);
  assert.ok(l.start('b', 'x'), 'another address may still log in');
  t = WINDOW_MS;
  assert.ok(l.start('a', 'x'));
});

test('many addresses together never reach the limit of 20 for the token', () => {
  const l = loginLimits(() => 0);
  let allowed = 0;
  for (let i = 0; i < 200; i++) if (l.start(`address${i}`, `u${i}`)) allowed++;
  assert.equal(allowed, ALL_TOGETHER);
  assert.ok(allowed < 20);
});

test('a wait for one username does not stop the others, a wait for the token does', () => {
  let t = 0;
  const l = loginLimits(() => t);
  l.start('a', 'Anna').pause(5000, true);
  assert.equal(l.start('b', 'anna'), null);
  l.start('b', 'bo').pause(5000, false);
  assert.equal(l.start('c', 'cia'), null);
  t = 5000;
  assert.ok(l.start('c', 'anna'));
});

test('a refused check is sent once, answered at once, and says who must wait', async () => {
  for (const [code, userOnly] of [[10012, true], [10013, false], [10016, false]]) {
    const { api, calls } = fake(() => Response.json({ code }, { status: 429, headers: { 'retry-after': '300' } }));
    const t = Date.now();
    assert.deepEqual(await api.checkLogin('u', 'p'), { valid: false, busy: true, waitMs: 300000, userOnly });
    assert.equal(calls.checks, 1);
    assert.ok(Date.now() - t < 1000);
  }
});

test('right and wrong logins', async () => {
  const right = fake(() => Response.json({ data: { valid: true, user: { id: 5, name: 'Eva', username: 'e' } } }));
  assert.deepEqual(await right.api.checkLogin('e', 'p'), { valid: true, user: { id: 5, name: 'Eva' } });
  const wrong = fake(() => Response.json({ data: { valid: false, user: null } }));
  assert.deepEqual(await wrong.api.checkLogin('e', 'p'), { valid: false });
});
