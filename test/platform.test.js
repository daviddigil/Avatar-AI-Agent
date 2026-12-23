import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricing } from '../src/pricing.js';
import { createApp } from '../src/server.js';

test('prices are provider cost plus 25%, annual is 12 months, AED at 3.6725', () => {
  const p = pricing();
  assert.deepEqual([p.hobby.month.usd, p.pro.month.usd, p.scale.month.usd], [1250, 6125, 31125]);
  assert.deepEqual([p.hobby.year.usd, p.pro.year.usd, p.scale.year.usd], [15000, 73500, 373500]);
  assert.deepEqual([p.hobby.month.aed, p.hobby.year.aed, p.pro.month.aed, p.pro.year.aed, p.scale.month.aed, p.scale.year.aed], [4591, 55088, 22494, 269929, 114307, 1371679]);
  assert.equal(p.hobby.extraMinute.usd, 1.25);
  assert.equal(pricing({ MARKUP_PERCENT: '50' }).hobby.month.usd, 1500);
});

test('developer API (when enabled) meters in full and respects the shared call limit', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (input, options) => String(input) === 'https://api.simli.ai/compose/token' ? Response.json({ session_token: 'tok' }) : originalFetch(input, options);
  const env = { DEVELOPER_API_ENABLED: 'true', SIMLI_API_KEY: 'k', SIMLI_USE_PRESETS: 'true', SIMLI_MAX_CONCURRENT: '1' };
  const server = await new Promise(r => { const s = createApp({ env, dbFile: null }).listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (route, method = 'GET', body, key) => { const r = await originalFetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() }; };
  try {
    const login = (await call('/api/account/register', 'POST', { company: 'Dev', email: 'd@example.test', password: 'example-password' })).data.token;
    await call('/api/workspace/ai-key', 'PUT', { key: 'sk-test-clientkey-1234567890' }, login);
    await call('/api/workspace', 'PUT', { published: true }, login);
    const { key } = (await call('/api/workspace/developer-key', 'POST', {}, login)).data;
    assert.match(key, /^ccp_/);
    assert.equal((await call('/api/v1/sessions', 'POST', {}, 'ccp_wrong')).status, 401);
    const first = await call('/api/v1/sessions', 'POST', {}, key);
    assert.equal(first.status, 201); assert.equal(first.data.token, 'tok');
    assert.equal((await call('/api/v1/sessions', 'POST', {}, key)).status, 503, 'only one concurrent call allowed');
    await call('/api/v1/sessions/' + first.data.sessionId, 'DELETE', null, key);
    assert.equal((await call('/api/billing', 'GET', null, login)).data.usage.used, 5, 'stopping early does not reduce the count');
    assert.equal((await call('/api/v1/sessions', 'POST', {}, key)).status, 201, 'line freed');
  } finally { global.fetch = originalFetch; server.close(); }
});
