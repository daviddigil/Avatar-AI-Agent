import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server.js';
import { detectLanguage } from '../src/i18n.js';

let srv, base, fake, fakeUrl, llmCalls = [];
const listen = app => new Promise(r => { const s = app.listen(0, () => r(s)); });
const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));

before(async () => {
  // Fake OpenAI-compatible LLM (stands in for Ollama/vLLM/OpenAI/Gemini) that exercises the tool loop.
  fake = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const body = JSON.parse(b); llmCalls.push(body);
      const last = body.messages.at(-1);
      const msg = last.role === 'tool'
        ? { role: 'assistant', content: `Sí, tenemos: ${JSON.parse(last.content)[0].title}` }
        : { role: 'assistant', content: null, tool_calls: [{ id: 't1', type: 'function', function: { name: 'search_products', arguments: '{"query":"headphones"}' } }] };
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: msg }] }));
    });
  });
  fakeUrl = `http://localhost:${(await listen({ listen: (p, cb) => fake.listen(p, cb) })).address().port}/v1`;
  srv = await listen(createApp({ env: { SELF_HOSTED_LLM_URL: fakeUrl }, dbFile: null }));
  base = `http://localhost:${srv.address().port}`;
});
after(() => { srv.close(); fake.close(); });

test('language detection', () => {
  assert.equal(detectLanguage('¿Tienen zapatos?'), 'es');
  assert.equal(detectLanguage('मुझे बैग चाहिए'), 'hi');
  assert.equal(detectLanguage('Bonjour, avez-vous des chaussures'), 'fr');
  assert.equal(detectLanguage('show me shoes'), 'en');
});

test('health + config', async () => {
  const h = await fetch(base + '/api/health').then(r => r.json());
  assert.equal(h.ok, true);
  const c = await fetch(base + '/api/config').then(r => r.json());
  assert.equal(c.providers.selfhosted.ready, true);
  assert.equal(c.providers.openai.ready, false);
});

test('rule brain: search, stock, order, status (no keys)', async () => {
  const s = await post('/api/chat', { message: 'do you have sneakers?', provider: 'openai' });
  assert.equal(s.body.brain, 'rules');
  assert.match(s.body.reply, /White Running Sneakers/);
  assert.match(s.body.reply, /5 in stock/);
  const o = await post('/api/chat', { message: 'order 2 of p2', sessionId: s.body.sessionId, provider: 'openai' });
  const id = o.body.reply.match(/ORD-\d+/)[0];
  assert.ok(o.body.actions.some(a => a.tool === 'create_order'));
  const p = await fetch(base + '/api/products?q=sneakers').then(r => r.json());
  assert.equal(p[0].stock, 3, 'stock decremented');
  const st = await post('/api/chat', { message: `status of ${id}`, provider: 'openai' });
  assert.match(st.body.reply, /confirmed/);
});

test('rule brain: refuses to oversell out-of-stock items', async () => {
  const o = await post('/api/chat', { message: 'order 1 of p3', provider: 'openai' });
  assert.match(o.body.reply, /Only 0/);
});

test('rule brain replies in customer language', async () => {
  const r = await post('/api/chat', { message: '¿Tienen zapatos?', provider: 'openai' });
  assert.equal(r.body.lang, 'es');
  assert.match(r.body.reply, /Esto es lo que encontré/);
  const h = await post('/api/chat', { message: 'मुझे बैग चाहिए', provider: 'openai' });
  assert.equal(h.body.lang, 'hi');
});

test('LLM brain (self-hosted) runs the tool loop', async () => {
  llmCalls = [];
  const r = await post('/api/chat', { message: '¿tienen auriculares?', provider: 'selfhosted' });
  assert.match(r.body.brain, /^llm:/);
  assert.equal(r.body.actions[0].tool, 'search_products');
  assert.match(r.body.reply, /Wireless Bluetooth Headphones/);
  assert.equal(llmCalls.length, 2);
  assert.ok(llmCalls[0].tools.length === 4);
  assert.match(llmCalls[0].messages[0].content, /same language/);
});

test('avatar CRUD', async () => {
  const a = await post('/api/avatars', { name: 'Raj', voice: 'male', language: 'hi', provider: 'heygen', heygenAvatarId: 'X1' });
  assert.equal(a.body.name, 'Raj');
  const list = await fetch(base + '/api/avatars').then(r => r.json());
  assert.ok(list.find(x => x.id === a.body.id));
  const d = await fetch(base + '/api/avatars/' + a.body.id, { method: 'DELETE' }).then(r => r.json());
  assert.equal(d.ok, true);
});

test('custom store connector', async () => {
  const shop = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/products')) return res.end(JSON.stringify([{ id: 'x9', title: 'Saree Silk', price: 50, currency: 'INR', stock: 3 }]));
    res.end('{}');
  });
  await new Promise(r => shop.listen(0, r));
  const c = await post('/api/store', { type: 'custom', baseUrl: `http://localhost:${shop.address().port}` });
  assert.equal(c.body.ok, true);
  const r = await post('/api/chat', { message: 'saree', provider: 'openai' });
  assert.match(r.body.reply, /Saree Silk/);
  const bad = await post('/api/store', { type: 'custom', baseUrl: 'http://localhost:1' });
  assert.equal(bad.status, 400);
  await post('/api/store', { type: 'mock' });
  shop.close();
});

test('admin token protects config endpoints', async () => {
  const s = await listen(createApp({ env: { ADMIN_TOKEN: 'secret' }, dbFile: null }));
  const u = `http://localhost:${s.address().port}`;
  const r1 = await fetch(u + '/api/avatars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"x"}' });
  assert.equal(r1.status, 401);
  const r2 = await fetch(u + '/api/avatars', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret' }, body: '{"name":"x"}' });
  assert.equal(r2.status, 200);
  s.close();
});

test('realtime token endpoints report missing keys safely', async () => {
  for (const p of ['heygen', 'openai', 'google']) {
    const r = await post('/api/realtime/' + p, {});
    assert.match(r.body.error, /not configured/);
  }
});
