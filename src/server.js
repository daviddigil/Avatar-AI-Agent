import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createStore, STORE_TYPES } from './stores/index.js';
import { agentTurn } from './agent.js';
import { createDb } from './db.js';
import { LANGS } from './i18n.js';
import { llmConfig } from './llm.js';
import { heygenToken, openaiRealtimeToken, geminiLiveToken } from './realtime.js';
import { mountWorkspaces } from './workspaces.js';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ env = process.env, dbFile = env.DB_FILE ?? path.join(__dirname, '../data/db.json') } = {}) {
  const app = express();
  const db = createDb(dbFile);
  let store = createStore(db.getStoreConfig());
  const sessions = new Map();

  app.use('/api/billing/webhook', express.raw({type:'application/json',limit:'1mb'}));
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Agent-ID'); res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS'); req.method === 'OPTIONS' ? res.sendStatus(204) : next(); });
  app.get('/agent.html', (req, res) => {
    const file = req.query.avatar || req.query.provider ? 'legacy-agent.html' : 'call.html';
    res.sendFile(path.join(__dirname, '../public', file));
  });
  app.use(express.static(path.join(__dirname, '../public')));
  app.use('/vendor/livekit', express.static(path.join(__dirname, '../node_modules/livekit-client/dist')));
  let simliBundle;
  app.get('/vendor/simli/client.mjs', async (_, res) => {
    if (!env.SIMLI_API_KEY) return res.sendStatus(404);
    try {
      simliBundle ||= build({
        stdin: { contents: "export { SimliClient, LogLevel } from 'simli-client';", resolveDir: path.join(__dirname, '..') },
        bundle: true, format: 'esm', platform: 'browser', write: false, minify: true,
      }).then(result => result.outputFiles[0].text).catch(error => { simliBundle = null; throw error; });
      res.type('application/javascript').send(await simliBundle);
    } catch { res.sendStatus(503); }
  });
  mountWorkspaces(app, env, dbFile ? `${dbFile}.workspaces` : null);

  const requireAdmin = (req, res, next) => {
    if ((!env.ADMIN_TOKEN && env.NODE_ENV !== 'production') || (env.ADMIN_TOKEN && req.get('Authorization') === `Bearer ${env.ADMIN_TOKEN}`)) return next();
    res.status(401).json({ error: 'admin token required' });
  };

  app.get('/api/health', (_, res) => res.json({ ok: true, store: store.type }));
  app.get('/api/config', (_, res) => res.json({
    languages: LANGS, storeTypes: STORE_TYPES, store: store.type,
    providers: {
      heygen: { avatar: !!env.HEYGEN_API_KEY, brain: !!llmConfig('heygen', env) },
      openai: { ready: !!llmConfig('openai', env) },
      google: { ready: !!llmConfig('google', env) },
      selfhosted: { ready: !!llmConfig('selfhosted', env) },
    },
  }));

  app.get('/api/avatars', (_, res) => res.json(db.listAvatars()));
  app.post('/api/avatars', requireAdmin, (req, res) => res.json(db.saveAvatar(req.body)));
  app.delete('/api/avatars/:id', requireAdmin, (req, res) => res.json({ ok: db.deleteAvatar(req.params.id) }));

  app.get('/api/store', requireAdmin, (_, res) => { const { accessToken, consumerSecret, apiKey, ...safe } = db.getStoreConfig(); res.json(safe); });
  app.post('/api/store', requireAdmin, async (req, res) => {
    const cfg = req.body || {};
    if (!STORE_TYPES.includes(cfg.type)) return res.status(400).json({ error: 'invalid store type' });
    try {
      const candidate = createStore(cfg);
      const sample = await candidate.searchProducts('');
      store = candidate; db.setStoreConfig(cfg);
      res.json({ ok: true, type: cfg.type, productCount: sample?.length ?? 0 });
    } catch (e) { res.status(400).json({ error: `Connection test failed: ${e.message}` }); }
  });

  app.get('/api/products', async (req, res) => {
    try { res.json(await store.searchProducts(req.query.q || '')); } catch (e) { res.status(502).json({ error: e.message }); }
  });

  app.post('/api/chat', async (req, res) => {
    const { message, sessionId = crypto.randomUUID(), avatarId, language, customer } = req.body || {};
    if (!message || typeof message !== 'string') return res.status(400).json({ error: 'message required' });
    const avatar = db.getAvatar(avatarId);
    const session = sessions.get(sessionId) || { history: [], customer: {} };
    if (customer) session.customer = { ...session.customer, ...customer };
    sessions.set(sessionId, session);
    if (sessions.size > 5000) sessions.delete(sessions.keys().next().value);
    try {
      const out = await agentTurn({ text: message.slice(0, 2000), session, store, avatar, provider: req.body.provider || avatar.provider, env, langOverride: language || avatar.language });
      res.json({ sessionId, ...out });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Realtime session tokens (browser connects directly to vendor with a short-lived token)
  const legacyRealtime = (req, res, next) => env.NODE_ENV === 'production' ? requireAdmin(req, res, next) : next();
  app.post('/api/realtime/heygen', legacyRealtime, async (_, res) => res.json(await heygenToken(env)));
  app.post('/api/realtime/openai', legacyRealtime, async (req, res) => res.json(await openaiRealtimeToken(env, req.body)));
  app.post('/api/realtime/google', legacyRealtime, async (_, res) => res.json(await geminiLiveToken(env)));

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`ChatCartPro Avatar Agent on http://localhost:${port}`));
}
