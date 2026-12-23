// Developer access for clients who build their own page. Mounted only when DEVELOPER_API_ENABLED=true:
// the video provider's terms restrict sublicensing its API, so get written permission before switching it on.
export function mountDeveloperApi(app, { data, save, requireUser, find, token, digest, gate, startSession, finishSession }) {
  const sessions = new Map();
  app.get('/api/workspace/developer-key', requireUser, (req, res) => res.json({ set: Boolean(req.workspace.apiKeyHash) }));
  app.post('/api/workspace/developer-key', requireUser, (req, res) => {
    const key = 'ccp_' + token();
    req.workspace.apiKeyHash = digest(key); save();
    res.json({ key }); // shown once; only the hash is stored
  });
  const requireKey = (req, res, next) => {
    const hash = digest(String(req.get('Authorization') || '').replace(/^Bearer /, ''));
    const agent = data.workspaces.find(w => w.apiKeyHash === hash);
    req.workspace = agent && find(agent.id);
    if (!req.workspace) return res.status(401).json({ error: 'Invalid API key. Publish your avatar and check the key.' });
    next();
  };
  app.post('/api/v1/sessions', gate('developer', 20), requireKey, async (req, res) => {
    const started = await startSession(req.workspace);
    if (started.error) return res.status(started.status).json({ error: started.error });
    const { video } = started;
    sessions.set(video.usageId, { video, workspace: req.workspace.id });
    setTimeout(() => sessions.delete(video.usageId), started.seconds * 1000).unref();
    res.status(201).json({ sessionId: video.usageId, token: video.client.token, sessionSeconds: started.seconds });
  });
  // The developer is the one being billed, so an early "stop" is not trusted: the reserved minutes are counted in full.
  app.delete('/api/v1/sessions/:id', requireKey, async (req, res) => {
    const session = sessions.get(req.params.id);
    if (session?.workspace === req.workspace.id) { sessions.delete(req.params.id); await finishSession(session.video); }
    res.json({ ok: true });
  });
}
