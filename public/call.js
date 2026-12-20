import { speechLang, speak } from './avatar.js';
const $ = s => document.querySelector(s), agent = new URLSearchParams(location.search).get('agent') || 'demo';
const root = `/api/public/${encodeURIComponent(agent)}`;
let profile, token, room, socket, heartbeat, pending, videoEnabled = false, speaking = false, voice = false, recorder, busy = false;
const status = message => { $('#status').textContent = message; };
async function request(path, method = 'GET', body) {
  const response = await fetch(root + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error((await response.json()).error || 'Request failed'); return response;
}
function add(role, text) { const el = document.createElement('div'); el.className = `message ${role}`; el.textContent = text; $('#log').append(el); $('#log').scrollTop = $('#log').scrollHeight; }
function showProducts(products) {
  $('#products').replaceChildren(...products.slice(0, 4).map(product => {
    const el = document.createElement('div'); el.className = 'product'; el.textContent = `${product.title} · ${product.price} ${product.currency}`;
    if (typeof product.url === 'string' && /^https:\/\//i.test(product.url)) { const a = document.createElement('a'); a.href = product.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = ' View product ↗'; el.append(a); }
    return el;
  }));
}
async function init() {
  try { profile = await (await request('')).json(); token = (await (await request('/session', 'POST', {})).json()).token;
    $('#company').textContent = profile.company; $('#name').textContent = `Talk to ${profile.name}`; $('#portrait').className = `portrait ${profile.portrait}`;
    $('#startVideo').disabled = !profile.videoReady; if (!profile.videoReady) status('Live video is currently unavailable. You can chat or use voice input.');
    add('assistant', `Hi! I'm ${profile.name}, the AI assistant for ${profile.company}. How can I help?`);
  } catch(e) { status(e.message); $('#composer').querySelector('button').disabled = true; $('#startVideo').disabled = true; }
}
function command(type, extra = {}) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, ...extra })); }
async function startVideo() {
  $('#startVideo').disabled = true; status('Connecting to live video…');
  try {
    const session = await (await request('/video', 'POST', {})).json();
    const sdk = await import('https://esm.sh/livekit-client@2.15.5'); room = new sdk.Room();
    room.on(sdk.RoomEvent.TrackSubscribed, track => { const element = track.attach(); element.autoplay = true; if (track.kind === 'video') element.playsInline = true; $('#stage').append(element); });
    room.on(sdk.RoomEvent.Disconnected, () => { if (videoEnabled) { videoEnabled = false; status('Live video disconnected. Continue by text.'); void stopVideo(); } });
    await room.connect(session.url, session.accessToken);
    socket = new WebSocket(session.socketUrl);
    await new Promise((resolve, reject) => {
      const wait = setTimeout(() => reject(new Error('Video connection timed out')), 15_000);
      socket.onmessage = event => { const message = JSON.parse(event.data); if (message.type === 'session.state_updated' && message.state === 'connected') { clearTimeout(wait); resolve(); } if (['agent.speak_ended','agent.speak_interrupted','error'].includes(message.type)) speaking = false; };
      socket.onerror = () => { clearTimeout(wait); reject(new Error('Video connection unavailable')); };
      socket.onclose = () => { clearTimeout(wait); reject(new Error('Video connection closed')); if (videoEnabled) { videoEnabled = false; status('Live video disconnected. Continue by text.'); void stopVideo(); } };
    });
    videoEnabled = true; heartbeat = setInterval(() => command('session.keep_alive'), 45_000); $('#mode').textContent = session.sandbox ? 'Live video · sandbox' : 'Live video'; $('#stopVideo').hidden = false; $('#startVideo').hidden = true; status('Live video connected.');
  } catch(error) { await stopVideo(); status(error.message || 'Video unavailable'); }
}
async function stopVideo() {
  videoEnabled = false; speaking = false; clearInterval(heartbeat); socket?.close(); socket = null; if (room) { const current = room; room = null; await current.disconnect(); }
  $('#stage').querySelectorAll('video,audio').forEach(el => el.remove()); $('#mode').textContent = 'AI assistant'; $('#stopVideo').hidden = true; $('#startVideo').hidden = false; $('#startVideo').disabled = !profile?.videoReady;
  if (token) await request('/video', 'DELETE').catch(() => {});
}
async function videoSpeak() {
  const audio = new Uint8Array(await (await request('/speech','POST',{})).arrayBuffer());
  if (!videoEnabled) return; speaking = true; const event_id = crypto.randomUUID();
  for (let offset = 0; offset < audio.length; offset += 48000) {
    const bytes = audio.subarray(offset, offset + 48000); let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    command('agent.speak', { event_id, audio: btoa(binary) });
  }
  command('agent.speak_end');
}
async function say(text) {
  if (!token || busy || !text.trim()) return; busy = true; $('#composer button').disabled = true; add('user', text); $('#composer').elements.message.value = '';
  if (speaking) { command('agent.interrupt'); speaking = false; } if ('speechSynthesis' in window) speechSynthesis.cancel();
  try { const answer = await (await request('/chat', 'POST', { message: text })).json(); add('assistant', answer.reply); showProducts(answer.products || []); pending = answer.pending; $('#reviewOrder').hidden = !pending;
    if (videoEnabled) { try { await videoSpeak(); } catch { status('Live speech unavailable. The answer is shown in chat.'); } }
    else if (voice) speak(answer.reply, answer.lang, 'female', { speaking() {} });
  } catch(e) { add('assistant', e.message); }
  finally { busy = false; $('#composer button').disabled = false; }
}
$('#composer').onsubmit = e => { e.preventDefault(); void say(e.target.elements.message.value); };
$('#startVideo').onclick = startVideo; $('#stopVideo').onclick = () => { void stopVideo(); status('Video ended. You can continue by text.'); };
$('#voiceToggle').onclick = e => { voice = !voice; e.target.setAttribute('aria-pressed', String(voice)); e.target.textContent = voice ? 'Voice on' : 'Voice off'; if (!voice && 'speechSynthesis' in window) speechSynthesis.cancel(); };
$('#mic').onclick = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SpeechRecognition) return status('Voice input is unavailable in this browser. Type your message instead.');
  if (recorder) { recorder.abort(); return; } if (videoEnabled) { command('agent.interrupt'); command('agent.start_listening'); }
  if ('speechSynthesis' in window) speechSynthesis.cancel(); recorder = new SpeechRecognition(); recorder.lang = profile?.language === 'auto' ? navigator.language : speechLang(profile?.language); recorder.interimResults = false;
  $('#mic').setAttribute('aria-pressed','true'); $('#mic').textContent = 'Listening…'; recorder.onresult = e => void say(e.results[0][0].transcript); recorder.onerror = () => status('Microphone unavailable. Type your message instead.'); recorder.onend = () => { recorder = null; $('#mic').textContent = '🎙 Speak'; $('#mic').setAttribute('aria-pressed','false'); command('agent.stop_listening'); }; try { recorder.start(); } catch { recorder = null; status('Microphone unavailable.'); }
};
$('#contact').onclick = () => $('#leadDialog').showModal(); $('#closeLead').onclick = () => $('#leadDialog').close();
$('#reviewOrder').onclick = () => { if (!pending) return; $('#quote').textContent = pending.items.map(item => `${item.quantity} × ${item.title} (${item.price} ${item.currency})`).join('\n') + `\nTotal: ${pending.total.toFixed(2)} ${pending.currency}`; $('#orderDialog').showModal(); };
$('#closeOrder').onclick = () => $('#orderDialog').close();
$('#orderForm').onsubmit = async e => { e.preventDefault(); const form = e.target, button = form.querySelector('button'); button.disabled = true; try { const body = Object.fromEntries(new FormData(form)); const result = await (await request('/checkout','POST',{...body,id:pending.id,confirm:form.elements.confirm.checked})).json(); pending = null; $('#reviewOrder').hidden = true; $('#orderDialog').close(); add('assistant', `${result.demo ? 'Demo order' : 'Order'} ${result.id}: ${result.status}.`); if (result.checkoutUrl && /^https:\/\//i.test(result.checkoutUrl)) { const link = document.createElement('a'); link.href = result.checkoutUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Open secure checkout ↗'; $('#log').append(link); } } catch(error) { $('#orderStatus').textContent = error.message; } finally { button.disabled = false; } };
$('#leadForm').onsubmit = async e => { e.preventDefault(); const form = e.target, body = Object.fromEntries(new FormData(form)); body.consent = form.elements.consent.checked; try { const result = await (await request('/lead','POST',body)).json(); $('#leadStatus').textContent = result.demo ? 'Demo request received. No actual lead was sent.' : 'Your request was recorded for the team.'; form.querySelector('button').disabled = true; } catch(error) { $('#leadStatus').textContent = error.message; } };
window.addEventListener('pagehide', () => { if (videoEnabled && token) fetch(root + '/video', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {}); socket?.close(); });
void init();
