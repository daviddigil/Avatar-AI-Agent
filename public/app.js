import { renderAvatar, speak, speechLang } from '/avatar.js';
const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
let cfg, avatars, avatar, av, sessionId = null, heygen = null;

function add(cls, text) { const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text; $('#log').append(d); $('#log').scrollTop = 1e9; return d; }
function meta(text) { const d = document.createElement('div'); d.className = 'meta'; d.textContent = text; $('#log').append(d); }

async function init() {
  [cfg, avatars] = await Promise.all([fetch('/api/config').then(r => r.json()), fetch('/api/avatars').then(r => r.json())]);
  for (const [k, v] of Object.entries(cfg.languages)) $('#lang').add(new Option(v, k));
  avatars.forEach(a => $('#avatarSel').add(new Option(a.name, a.id)));
  if (params.get('avatar')) $('#avatarSel').value = params.get('avatar');
  $('#avatarSel').onchange = pickAvatar; $('#provider').onchange = setupEngine;
  pickAvatar();
}
function pickAvatar() {
  avatar = avatars.find(a => a.id === $('#avatarSel').value) || avatars[0];
  av = renderAvatar($('#avatar'), avatar);
  $('#provider').value = params.get('provider') || avatar.provider || 'selfhosted';
  $('#lang').value = avatar.language || 'auto';
  setupEngine();
}
async function setupEngine() {
  const p = $('#provider').value, s = cfg.providers;
  const brain = p === 'heygen' ? s.heygen.brain : s[p].ready;
  $('#status').innerHTML = brain ? `<span class="ok">● ${p} brain connected</span>` : `<span class="bad">● ${p} not configured — using built-in demo brain</span>`;
  if (heygen) { try { await heygen.stopAvatar(); } catch {} heygen = null; renderAvatar($('#avatar'), avatar); }
  if (p === 'heygen' && s.heygen.avatar && avatar.heygenAvatarId) startHeygen().catch(e => meta('HeyGen: ' + e.message));
}
async function startHeygen() {
  const { token, error } = await fetch('/api/realtime/heygen', { method: 'POST' }).then(r => r.json());
  if (error) throw new Error(error);
  const mod = await import('https://esm.sh/@heygen/streaming-avatar@2');
  const SA = mod.default;
  heygen = new SA({ token });
  heygen.on(mod.StreamingEvents.STREAM_READY, e => {
    $('#avatar').innerHTML = '<video autoplay playsinline></video>';
    const v = $('#avatar video'); v.srcObject = e.detail; v.play();
  });
  await heygen.createStartAvatar({ avatarName: avatar.heygenAvatarId, quality: mod.AvatarQuality.Medium, language: $('#lang').value === 'auto' ? 'en' : $('#lang').value });
}

async function send(text) {
  if (!text.trim()) return;
  add('user', text); $('#q').value = '';
  const thinking = add('bot', '…');
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, sessionId, avatarId: avatar.id, provider: $('#provider').value, language: $('#lang').value }) }).then(r => r.json());
    if (r.error) throw new Error(r.error);
    sessionId = r.sessionId; thinking.textContent = r.reply;
    if (r.actions?.length) meta(`🔧 ${r.actions.map(a => a.tool).join(', ')} · ${r.brain} · ${r.lang}`);
    if ($('#voiceOn').checked) {
      if (heygen) heygen.speak({ text: r.reply, task_type: 'repeat' }); // HeyGen lip-syncs OUR agent's answer
      else speak(r.reply, r.lang, avatar.voice, av);
    }
  } catch (e) { thinking.textContent = '⚠️ ' + e.message; }
}
$('#f').onsubmit = e => { e.preventDefault(); send($('#q').value); };
$('#chips').onclick = e => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); };
$('#mic').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return meta('Voice input not supported in this browser');
  const rec = new SR(); rec.lang = $('#lang').value === 'auto' ? navigator.language : speechLang($('#lang').value);
  rec.onresult = e => send(e.results[0][0].transcript); $('#mic').textContent = '⏺'; rec.onend = () => ($('#mic').textContent = '🎤'); rec.start();
};
init();
