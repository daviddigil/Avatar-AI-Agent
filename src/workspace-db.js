import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const empty = () => ({ users: [], workspaces: [], tenants: [], connections: [], billingEvents: [], usage: [] });

function encryptionKey(file, env) {
  if (env.DATA_ENCRYPTION_KEY) {
    const key = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes in base64');
    return key;
  }
  const keyFile = file + '.key';
  try { return fs.readFileSync(keyFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const key = crypto.randomBytes(32);
  try { fs.writeFileSync(keyFile, key, { flag: 'wx', mode: 0o600 }); return key; }
  catch (error) { if (error.code !== 'EEXIST') throw error; return fs.readFileSync(keyFile); }
}

function codec(key) {
  const encrypt = value => {
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return [nonce, cipher.getAuthTag(), bytes].map(part => part.toString('base64')).join('.');
  };
  const decrypt = value => {
    const [nonce, tag, bytes] = value.split('.').map(part => Buffer.from(part, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(bytes), decipher.final()]).toString('utf8'));
  };
  return { encrypt, decrypt };
}

export function persistWorkspaces(file, env) {
  if (!file) return { data: empty(), save() {}, close() {} };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const key = encryptionKey(file, env);
  if (key.length !== 32) throw new Error('Invalid workspace encryption key');
  const { encrypt, decrypt } = codec(key);
  const database = new DatabaseSync(file + '.sqlite');
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);');
  const saved = database.prepare('SELECT payload FROM state WHERE id=1').get();
  const legacy = !saved && fs.existsSync(file);
  const data = { ...empty(), ...(saved ? decrypt(saved.payload) : legacy ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}) };
  const write = database.prepare('INSERT INTO state(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload');
  const save = () => write.run(encrypt(data));
  if (legacy) {
    save();
    const encrypted = encrypt(JSON.parse(fs.readFileSync(file, 'utf8')));
    fs.writeFileSync(file + '.legacy.enc', encrypted, { mode: 0o600 });
    fs.unlinkSync(file);
  }
  return { data, save, close:()=>database.close() };
}
