const $ = s => document.querySelector(s);
let token = sessionStorage.getItem('ccp-token'), workspace, face, creating = true;
const status = text => { $('#status').textContent = text; };
async function api(path, method = 'GET', body) {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed'); return data;
}
const run = action => async event => { event?.preventDefault(); try { await action(event); } catch (error) { status(error.message); } };
function choose(key) { face = key; document.querySelectorAll('[data-face]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.face === key))); }
async function load() {
  const [{ faces, developerApi }, w, key] = await Promise.all([api('/api/faces'), api('/api/workspace'), api('/api/workspace/ai-key')]);
  workspace = w; $('#auth').hidden = true; $('#steps').hidden = false;
  $('#faces').replaceChildren(...faces.map(f => {
    const button = document.createElement('button'), picture = document.createElement('span'), name = document.createElement('span');
    button.type = 'button'; button.className = 'avatar-choice'; button.dataset.face = f.key; picture.className = `portrait ${f.key}`; name.textContent = f.name;
    button.append(picture, name); button.onclick = () => choose(f.key); return button;
  }));
  choose(w.portrait);
  $('#faceForm').elements.name.value = w.name; $('#faceForm').elements.company.value = w.company;
  $('#keyState').textContent = key.set ? `Key saved (ends in ${key.ends}).` : 'No key yet. Live video stays off until you add one.';
  $('#embed').value = `<script src="${location.origin}/embed.js" data-agent="${w.id}"></script>`;
  $('#publish').textContent = w.published ? 'Published ✓' : 'Publish avatar';
  $('#preview').href = `/call.html?agent=${encodeURIComponent(w.id)}`; $('#preview').hidden = !w.published;
  $('#developer').hidden = !developerApi;
  if (developerApi) $('#prompt').value = `Build a web page with a live talking avatar using the ChatCartPro AI Avatar Agent API.
1. Put my key in .env.local as CHATCARTPRO_API_KEY. Never send it to the browser.
2. On the server, POST ${location.origin}/api/v1/sessions with header "Authorization: Bearer <key>". It returns { sessionId, token, sessionSeconds }.
3. In the browser: const { AvatarClient, LogLevel } = await import('${location.origin}/vendor/avatar/client.mjs'); create new AvatarClient(token, videoElement, audioElement, null, LogLevel.ERROR) and call start().
4. Send speech as 16 kHz mono PCM16 chunks of 6000 bytes with sendAudioData().
5. When done, call stop() and DELETE ${location.origin}/api/v1/sessions/<sessionId> from the server.`;
}
function mode() { $('#auth').elements.company.closest('label').hidden = !creating; $('#auth').querySelector('h2').textContent = creating ? 'Create your account' : 'Sign in'; $('#authSubmit').textContent = creating ? 'Create account' : 'Sign in'; $('#authToggle').textContent = creating ? 'I already have an account' : 'Create a new account'; }
$('#authToggle').onclick = () => { creating = !creating; mode(); };
$('#auth').onsubmit = run(async e => { const result = await api(`/api/account/${creating ? 'register' : 'login'}`, 'POST', Object.fromEntries(new FormData(e.target))); token = result.token; sessionStorage.setItem('ccp-token', token); sessionStorage.removeItem('ccp-agent'); status(''); await load(); });
$('#faceForm').onsubmit = run(async e => { await api('/api/workspace', 'PUT', { ...workspace, ...Object.fromEntries(new FormData(e.target)), portrait: face }); await load(); status('Face saved.'); });
$('#keyForm').onsubmit = run(async e => { await api('/api/workspace/ai-key', 'PUT', Object.fromEntries(new FormData(e.target))); e.target.reset(); await load(); status('Key saved.'); });
$('#publish').onclick = run(async () => { await api('/api/workspace', 'PUT', { ...workspace, published: true }); await load(); status('Your avatar is live.'); });
$('#copy').onclick = run(async () => { await navigator.clipboard.writeText($('#embed').value); status('Code copied.'); });
$('#copyPrompt').onclick = run(async () => { await navigator.clipboard.writeText($('#prompt').value); status('Prompt copied.'); });
$('#newKey').onclick = run(async () => { if (!confirm('Create a new API key? Any previous key stops working.')) return; const { key } = await api('/api/workspace/developer-key', 'POST', {}); $('#apiKey').textContent = `Copy it now, it is shown once: ${key}`; });
mode();
// PUT /api/workspace replaces instructions too, so the current values are always sent back with each save.
if (token) load().catch(() => { sessionStorage.removeItem('ccp-token'); token = null; $('#auth').hidden = false; });
else $('#auth').hidden = false;
