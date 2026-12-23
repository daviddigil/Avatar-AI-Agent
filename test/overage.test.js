import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allowance, overageRates, plans } from '../src/plans.js';
import { createApp } from '../src/server.js';
import { persistWorkspaces } from '../src/workspace-db.js';

const paid = (over = {}) => ({ id: 't', plan: 'standard', billing: { subscriptionId: 'sub_1', status: 'active', currency: 'usd', periodStart: 1000, periodEnd: Date.now() + 1e9 }, ...over });
const rec = (minutes, period = 1000, tenant = 't') => ({ tenant, period, minutes });

test('allowance: included minutes only unless pay-as-you-go is on', () => {
  const t = paid();
  assert.equal(allowance(t, [rec(1000)]).remaining, 0);
  assert.equal(allowance(t, [rec(990)]).overage.enabled, false);
});

test('allowance: pay-as-you-go extends remaining by the cap and tracks overage used', () => {
  const t = paid({ overage: { enabled: true, capMinutes: 50 } });
  const a = allowance(t, [rec(1000), rec(20)]);
  assert.equal(a.overage.enabled, true);
  assert.equal(a.overage.used, 20);
  assert.equal(a.remaining, 30);
  assert.equal(allowance(t, [rec(1050)]).remaining, 0);
  assert.equal(allowance(t, [rec(500)]).overage.used, 0);
});

test('allowance: pay-as-you-go never applies to trial, unpaid or suspended accounts', () => {
  const trial = { id: 't', plan: 'trial', overage: { enabled: true, capMinutes: 100 } };
  assert.equal(allowance(trial, [rec(10, allowance(trial, []).period)]).remaining, 0);
  assert.equal(allowance(trial, []).overage.enabled, false);
  assert.equal(allowance(paid({ suspended: true, overage: { enabled: true, capMinutes: 100 } }), []).remaining, 0);
  assert.equal(allowance(paid({ billing: { subscriptionId: 's', status: 'past_due', periodEnd: Date.now() + 1e9 }, overage: { enabled: true, capMinutes: 100 } }), []).overage.enabled, false);
});

test('overage rates are configurable and validated', () => {
  assert.deepEqual(overageRates({}), { usd: 4, aed: 15, inr: 350 });
  assert.equal(overageRates({ OVERAGE_RATE_USD: '7' }).usd, 7);
  assert.equal(overageRates({ OVERAGE_RATE_USD: '-3' }).usd, 4);
  assert.ok(plans.standard.minutes > 0);
});

test('end to end: opt-in, cap, usage reaches Stripe meter exactly once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccp-ov-'));
  const file = path.join(dir, 'ws.json');
  const originalFetch = global.fetch;
  const stripeCalls = [];
  global.fetch = async (input, options) => {
    const url = String(input);
    if (url === 'https://api.simli.ai/compose/token') return Response.json({ session_token: 'tok' });
    if (url.startsWith('https://api.stripe.com/')) {
      stripeCalls.push({ url, body: String(options?.body || '') });
      if (url.includes('/v1/prices/price_ov')) return Response.json({ id: 'price_ov', active: true, currency: 'usd', unit_amount: 4, recurring: { usage_type: 'metered' } });
      if (url.includes('/v1/subscriptions/sub_1')) return Response.json({ id: 'sub_1', items: { data: [] } });
      if (url.endsWith('/v1/subscription_items')) return Response.json({ id: 'si_1' });
      if (url.endsWith('/v1/billing/meter_events')) return Response.json({ object: 'billing.meter_event' });
      return Response.json({}, { status: 404 });
    }
    return originalFetch(input, options);
  };
  const env = { SIMLI_API_KEY: 'k', SIMLI_USE_PRESETS: 'true', OPENAI_API_KEY: 'o', STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_dummy', STRIPE_PRICE_OVERAGE_USD: 'price_ov' };
  let server;
  try {
    // boot once to create the tenant, then seed it with a paid subscription whose included minutes are used up
    let app = createApp({ env, dbFile: file });
    server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const call = async (route, method = 'GET', body, token) => { const r = await originalFetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() }; };
    const reg = (await call('/api/account/register', 'POST', { company: 'Co', email: 'o@example.test', password: 'example-password' })).data;
    server.close();
    const db = persistWorkspaces(file + '.workspaces', env);
    const tenant = db.data.tenants.find(t => t.id === reg.workspace);
    Object.assign(tenant, { plan: 'standard', stripeCustomerId: 'cus_1', billing: { subscriptionId: 'sub_1', status: 'active', currency: 'usd', periodStart: Date.UTC(2026, 0, 1), periodEnd: Date.now() + 1e9 } });
    const period = tenant.billing.periodStart;
    db.data.usage.push({ id: 'old', tenant: tenant.id, agent: tenant.id, period, minutes: 1000, createdAt: '2026-01-02T00:00:00.000Z', status: 'ended' });
    db.save(); db.close();

    app = createApp({ env, dbFile: file });
    server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const b2 = 'http://127.0.0.1:' + server.address().port;
    const c2 = async (route, method = 'GET', body, token) => { const r = await originalFetch(b2 + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() }; };
    const token = (await c2('/api/account/login', 'POST', { email: 'o@example.test', password: 'example-password' })).data.token;
    await c2('/api/workspace', 'PUT', { published: true }, token);
    await c2('/api/workspace/ai-key', 'PUT', { key: 'sk-test-clientkey-1234567890' }, token);
    const visitor = (await c2('/api/public/' + tenant.id + '/session', 'POST', {})).data.token;

    // included minutes exhausted, pay-as-you-go off -> video blocked
    assert.equal((await c2('/api/public/' + tenant.id + '/video', 'POST', {}, visitor)).status, 402);
    // validation
    assert.equal((await c2('/api/billing/overage', 'POST', { enabled: true, capMinutes: 0 }, token)).status, 400);
    assert.equal((await c2('/api/billing/overage', 'POST', { enabled: true, capMinutes: 99999 }, token)).status, 400);
    // opt in with a 10-minute cap
    const on = await c2('/api/billing/overage', 'POST', { enabled: true, capMinutes: 10 }, token);
    assert.equal(on.status, 200); assert.equal(on.data.payAsYouGo.enabled, true);
    assert.ok(stripeCalls.some(c => c.url.endsWith('/v1/subscription_items')), 'metered price attached to the subscription');
    const billing = (await c2('/api/billing', 'GET', null, token)).data;
    assert.equal(billing.usage.remaining, 10); assert.equal(billing.payAsYouGo.ratePerMinute, 4);

    // a call is now allowed, and stopping it early bills exactly 1 minute of overage
    assert.equal((await c2('/api/public/' + tenant.id + '/video', 'POST', {}, visitor)).status, 200);
    await c2('/api/public/' + tenant.id + '/video', 'DELETE', null, visitor);
    await new Promise(r => setTimeout(r, 100));
    const meter = stripeCalls.filter(c => c.url.endsWith('/v1/billing/meter_events'));
    assert.equal(meter.length, 1);
    assert.match(meter[0].body, /value%5D=1|value\]=1|"value":"1"/);
    assert.match(meter[0].body, /cus_1/);
    const after = (await c2('/api/billing', 'GET', null, token)).data.usage;
    assert.equal(after.used, 1001); assert.equal(after.overage.used, 1); assert.equal(after.remaining, 9);

    // opt out stops further video
    await c2('/api/billing/overage', 'POST', { enabled: false }, token);
    assert.equal((await c2('/api/public/' + tenant.id + '/video', 'POST', {}, visitor)).status, 402);
  } finally { global.fetch = originalFetch; server?.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('opt-in is refused without an active paid subscription', async () => {
  const env = { STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_dummy', STRIPE_PRICE_OVERAGE_USD: 'price_ov' };
  const server = await new Promise(r => { const s = createApp({ env, dbFile: null }).listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const post = async (route, body, token) => { const r = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
    const reg = (await post('/api/account/register', { company: 'T', email: 't@example.test', password: 'example-password' })).data;
    assert.equal((await post('/api/billing/overage', { enabled: true, capMinutes: 50 }, reg.token)).status, 409);
    assert.equal((await post('/api/billing/overage', { enabled: true, capMinutes: 50 })).status, 401);
  } finally { server.close(); }
});
