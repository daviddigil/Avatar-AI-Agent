// Mint short-lived client tokens so browsers can open realtime avatar / voice sessions
// without ever seeing the server's API keys.
export async function heygenToken(env = process.env) {
  if (!env.HEYGEN_API_KEY) return { error: 'HEYGEN_API_KEY not configured' };
  const r = await fetch('https://api.heygen.com/v1/streaming.create_token', { method: 'POST', headers: { 'x-api-key': env.HEYGEN_API_KEY } });
  if (!r.ok) return { error: `HeyGen ${r.status}` };
  return { token: (await r.json()).data.token };
}
export async function openaiRealtimeToken(env = process.env, { voice = 'alloy', instructions } = {}) {
  if (!env.OPENAI_API_KEY) return { error: 'OPENAI_API_KEY not configured' };
  const r = await fetch('https://api.openai.com/v1/realtime/sessions', {
    method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: env.OPENAI_REALTIME_MODEL || 'gpt-4o-realtime-preview', voice, instructions }),
  });
  if (!r.ok) return { error: `OpenAI ${r.status}` };
  const d = await r.json();
  return { token: d.client_secret?.value, expiresAt: d.client_secret?.expires_at };
}
export async function geminiLiveToken(env = process.env) {
  if (!env.GEMINI_API_KEY) return { error: 'GEMINI_API_KEY not configured' };
  const expire = new Date(Date.now() + 30 * 60e3).toISOString();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${env.GEMINI_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uses: 1, expireTime: expire }),
  });
  if (!r.ok) return { error: `Gemini ${r.status}` };
  return { token: (await r.json()).name, expiresAt: expire };
}
