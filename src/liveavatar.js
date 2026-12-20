const BASE = 'https://api.liveavatar.com/v1/sessions';
const SANDBOX_AVATAR = 'dd73ea75-1218-4ef3-92ce-606d5f7fbc0a';

async function request(url, headers, body) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Provider request failed (${response.status})`);
  return (await response.json()).data;
}

export async function createLiveAvatar(env, portrait) {
  const sandbox = env.LIVEAVATAR_SANDBOX !== 'false';
  const avatarId = sandbox ? SANDBOX_AVATAR : env[`LIVEAVATAR_${portrait.toUpperCase()}_ID`] || env.LIVEAVATAR_AVATAR_ID;
  if (!avatarId) throw new Error('Avatar ID not configured');
  const { session_token: token, session_id: sessionId } = await request(`${BASE}/token`, { 'X-API-KEY': env.LIVEAVATAR_API_KEY }, { mode: 'LITE', is_sandbox: sandbox, avatar_id: avatarId });
  try {
    const session = await request(`${BASE}/start`, { Authorization: `Bearer ${token}` });
    if (!session.livekit_url || !session.livekit_client_token || !session.ws_url) throw new Error('Missing session credentials');
    return { sessionId: session.session_id || sessionId, client: { url: session.livekit_url, accessToken: session.livekit_client_token, socketUrl: session.ws_url, sandbox } };
  } catch (error) { await stopLiveAvatar(sessionId, env).catch(() => {}); throw error; }
}

export async function stopLiveAvatar(sessionId, env) {
  if (!sessionId) return;
  return request(`${BASE}/stop`, { 'X-API-KEY': env.LIVEAVATAR_API_KEY }, { session_id: sessionId, reason: 'USER_CLOSED' });
}

export async function speechAudio(env, text, voice) {
  const response = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice, input: text.slice(0, 3000), response_format: 'pcm' }), signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Speech failed (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}
