// Tiny JSON-file persistence for avatars + store connection (swap for Postgres in production).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function createDb(file) {
  const empty = { avatars: [{ id: 'default', name: 'Ava', look: { skin: '#f1c27d', hair: '#3b2a20', shirt: '#6c5ce7', bg: '#eef0ff' }, voice: 'female', language: 'auto', persona: 'shopping assistant', provider: 'selfhosted', heygenAvatarId: '', instructions: '' }], store: { type: 'mock' } };
  let data = empty;
  if (file && fs.existsSync(file)) { try { data = { ...empty, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {} }
  const save = () => { if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); } };
  return {
    listAvatars: () => data.avatars,
    getAvatar: id => data.avatars.find(a => a.id === id) || data.avatars[0],
    saveAvatar(a) {
      const clean = { id: a.id || crypto.randomUUID().slice(0, 8), name: String(a.name || 'Avatar').slice(0, 40), look: a.look || {}, voice: a.voice || 'female',
        language: a.language || 'auto', persona: String(a.persona || 'shopping assistant').slice(0, 80), provider: a.provider || 'selfhosted',
        heygenAvatarId: a.heygenAvatarId || '', photo: a.photo || '', instructions: String(a.instructions || '').slice(0, 2000),
        logo: String(a.logo || '').slice(0, 500), headline: String(a.headline || '').slice(0, 80), blurb: String(a.blurb || '').slice(0, 160), accent: a.accent || '' };
      const i = data.avatars.findIndex(x => x.id === clean.id);
      i >= 0 ? (data.avatars[i] = clean) : data.avatars.push(clean);
      save(); return clean;
    },
    deleteAvatar(id) { if (id === 'default') return false; data.avatars = data.avatars.filter(a => a.id !== id); save(); return true; },
    getStoreConfig: () => data.store,
    setStoreConfig(c) { data.store = c; save(); },
  };
}
