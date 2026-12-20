const BASE = 'https://api.simli.ai';
const PRESETS = { ava: '14c60d62-6ebf-424d-b626-1f4f91c33b04', maya: 'f735e62c-dce7-4c0b-8e85-1c7e21774c45', alex: 'a36d66df-a23d-4569-996b-d0e990019857' };

export function simliFace(env, portrait) {
  if (!env.SIMLI_API_KEY || !Object.hasOwn(PRESETS, portrait)) return null;
  const custom = env['SIMLI_' + portrait.toUpperCase() + '_FACE_ID'];
  return custom ? { id: custom, preset: false } : env.SIMLI_USE_PRESETS === 'true' ? { id: PRESETS[portrait], preset: true } : null;
}

export async function createSimli(env, portrait, maxSessionLength=300) {
  const face = simliFace(env, portrait);
  if (!face) throw new Error('Simli face is not configured');
  const response = await fetch(BASE + '/compose/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-simli-api-key': env.SIMLI_API_KEY },
    body: JSON.stringify({ faceId: face.id, maxSessionLength, maxIdleTime: 60, handleSilence: true, audioInputFormat: 'pcm16' }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('Simli session token failed (' + response.status + ')');
  const { session_token } = await response.json();
  if (!session_token) throw new Error('Simli did not return a session token');
  return { provider: 'simli', client: { provider: 'simli', token: session_token, preset: face.preset } };
}

// Simli expects 16 kHz signed 16-bit little-endian mono PCM. OpenAI returns 24 kHz PCM.
export function simliPcm(audio) {
  const samples = Math.floor(audio.length / 2);
  const output = Buffer.alloc(Math.floor(samples * 2 / 3) * 2);
  for (let i = 0; i < output.length / 2; i++) {
    const source = i * 1.5;
    const index = Math.floor(source);
    const a = audio.readInt16LE(index * 2);
    const b = audio.readInt16LE(Math.min(index + 1, samples - 1) * 2);
    output.writeInt16LE(Math.round(a + (b - a) * (source - index)), i * 2);
  }
  return output;
}
