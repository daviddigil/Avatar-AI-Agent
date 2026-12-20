import fs from 'node:fs/promises';
import path from 'node:path';
import { createLiveAvatar, stopLiveAvatar, speechAudio } from '../src/liveavatar.js';

const base = 'https://api.liveavatar.com';
const names = new Map([['ava', 'ChatCartPro Ava'], ['maya', 'ChatCartPro Maya'], ['alex', 'ChatCartPro Alex']]);
const statePath = path.resolve('data/liveavatar-training.json');
const key = process.env.LIVEAVATAR_API_KEY;
const [command, portrait, resolution = '720'] = process.argv.slice(2);

async function provider(endpoint, options = {}) {
  const response = await fetch(base + endpoint, { ...options, headers: { 'X-API-KEY': key, ...options.headers }, signal: AbortSignal.timeout(60_000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || (payload.code !== undefined && ![100, 1000].includes(payload.code))) {
    const message = typeof payload.message === 'string' ? payload.message : '';
    const error = new Error(`LiveAvatar ${response.status}${message ? `: ${message.slice(0, 300)}` : ''}`);
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

async function avatars() {
  const result = [];
  for (let page = 1; page <= 100; page++) {
    const data = await provider(`/v1/avatars?page=${page}&page_size=100`);
    result.push(...data.results);
    if (!data.next) return result;
  }
  throw new Error('Avatar listing exceeded pagination limit.');
}

async function loadState() {
  try { return JSON.parse(await fs.readFile(statePath, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}

async function saveState(state) {
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  const temporary = `${statePath}.${process.pid}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  await fs.rename(temporary, statePath);
}

function publicStatus(avatar) { return { id: avatar.id, name: avatar.name, status: avatar.status, expired: avatar.is_expired }; }

async function createPortrait(state) {
  if (!names.has(portrait) || !['720', '1080'].includes(resolution)) throw new Error('Usage: create ava|maya|alex [720|1080].');
  const name = names.get(portrait), existing = (await avatars()).find(a => a.name === name);
  const stored = state[portrait];
  if (stored?.id || existing) {
    const avatar = existing || await provider(`/v1/avatars/${stored.id}`);
    state[portrait] = { id: avatar.id, name, status: avatar.status }; await saveState(state);
    console.log(publicStatus(avatar)); return;
  }
  if (stored?.status === 'SUBMITTING' || stored?.status === 'UNCONFIRMED') throw new Error(`A previous ${name} upload has an uncertain result. Check the LiveAvatar avatar list before retrying.`);
  const file = path.resolve('avatar-training', `${portrait}.jpg`);
  const image = await fs.readFile(file);
  const form = new FormData();
  form.append('file', new Blob([image], { type: 'image/jpeg' }), `${portrait}.jpg`);
  form.append('resolution', resolution);
  form.append('emotion', 'friendly');
  state[portrait] = { name, status: 'SUBMITTING', date: new Date().toISOString() }; await saveState(state);
  let avatar;
  try { avatar = await provider('/v1-alpha/avatars/image', { method: 'POST', body: form }); }
  catch (error) { state[portrait].status = error.status >= 400 && error.status < 500 ? 'REJECTED' : 'UNCONFIRMED'; await saveState(state); throw error; }
  if (!avatar?.id) { state[portrait].status = 'UNCONFIRMED'; await saveState(state); throw new Error('Upload response did not contain an avatar ID.'); }
  state[portrait] = { name, id: avatar.id, status: avatar.status }; await saveState(state);
  try { await provider(`/v1/avatars/${avatar.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); }
  catch { console.log('Avatar is recorded locally; rename can be retried after training.'); }
  console.log(publicStatus({ ...avatar, name }));
}

async function main() {
  if (!key) throw new Error('Add LIVEAVATAR_API_KEY privately to .env before running this command.');
  const state = await loadState();
  if (command === 'list') { console.table((await avatars()).map(publicStatus)); return; }
  if (command === 'create') return createPortrait(state);
  if (command === 'status') {
    for (const [name, saved] of Object.entries(state)) {
      if (!saved.id) { console.log(name, saved.status); continue; }
      const avatar = await provider(`/v1/avatars/${saved.id}`); saved.status = avatar.status;
      console.log(publicStatus(avatar));
      if (avatar.status === 'ACTIVE') console.log(`LIVEAVATAR_${name.toUpperCase()}_ID=${avatar.id}`);
    }
    await saveState(state); return;
  }
  if (command === 'check') {
    if (!process.env.OPENAI_API_KEY) throw new Error('Add OPENAI_API_KEY privately to .env first.');
    console.log(`LiveAvatar authenticated. ${(await avatars()).length} custom avatar(s) found.`);
    const env = { ...process.env, LIVEAVATAR_SANDBOX: 'true' };
    const session = await createLiveAvatar(env, 'ava');
    try { const pcm = await speechAudio(env, 'Hello, I am Ava from ChatCartPro.', 'coral'); if (pcm.length < 2000 || pcm.length % 2) throw new Error('Voice audio was empty or invalid.'); console.log(`Sandbox session created and OpenAI voice returned ${pcm.length} PCM bytes.`); }
    finally { await stopLiveAvatar(session.sessionId, env); }
    return;
  }
  throw new Error('Usage: list | create ava|maya|alex [720|1080] | status | check');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
