// Video-call style avatar widget.
// Embed: <script src="https://YOUR-HOST/widget.js" data-avatar="default"></script>
// Optional: data-accent="#222" data-position="right|left"
(async () => {
  const sc = document.currentScript, origin = new URL(sc.src).origin;
  const id = sc.dataset.avatar || 'default', pos = sc.dataset.position === 'left' ? 'left' : 'right';
  const [cfg, avatars, mod] = await Promise.all([
    fetch(origin + '/api/config').then(r => r.json()), fetch(origin + '/api/avatars').then(r => r.json()), import(origin + '/avatar.js')]);
  const A = avatars.find(a => a.id === id) || avatars[0];
  const { renderAvatar, speak, speechLang } = mod;
  const accent = sc.dataset.accent || A.accent || '#2f2c2c';

  const host = document.createElement('div'); document.body.append(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
  :host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  .svg-av{width:100%;height:100%;display:block}.mouth{transform-origin:100px 128px;transition:transform .1s}
  .photo-av{position:relative;width:100%;height:100%}.photo-av img{width:100%;height:100%;object-fit:cover;display:block}
  .mouth-bar{position:absolute;left:44%;bottom:28%;width:12%;height:2%;background:#a33c;border-radius:50%;transition:transform .1s}
  button{cursor:pointer;font:inherit;border:0}
  .launch{position:fixed;${pos}:20px;bottom:20px;width:92px;height:92px;z-index:2147483646}
  .bub{width:92px;height:92px;border-radius:50%;overflow:hidden;border:3px solid #fff;box-shadow:0 4px 18px #0005;padding:0;background:#eee}
  .bub .av{width:100%;height:100%;transform:scale(1.5) translateY(8%)}
  .dismiss{position:absolute;top:-4px;right:-4px;width:26px;height:26px;border-radius:50%;background:#2b2b33;color:#fff;font-size:14px;line-height:1}
  .panel{position:fixed;${pos}:20px;bottom:20px;width:min(360px,calc(100vw - 24px));height:min(640px,calc(100vh - 24px));background:#fff;border-radius:18px;box-shadow:0 10px 40px #0006;overflow:hidden;z-index:2147483647;display:none;flex-direction:column}
  .panel.open{display:flex}
  @media(max-width:480px){.panel{${pos}:0;bottom:0;width:100vw;height:100dvh;border-radius:0}}
  .panel.full{width:min(960px,calc(100vw - 24px));height:calc(100vh - 24px)}
  .hd{background:${accent};color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;min-height:56px}
  .hd img{height:28px;background:#fff;border-radius:4px;padding:2px 6px}.hd b{font-size:16px}
  .x{background:none;color:#fff;font-size:26px;line-height:1}
  .hero{height:180px;background:#ddd;position:relative;overflow:hidden}.hero .av{width:100%;height:100%;transform:scale(1.25) translateY(6%)}
  .pitch{padding:20px}.pitch p{margin:0 0 14px;font-size:15px}
  .talk{width:100%;display:flex;gap:12px;align-items:center;background:${accent};color:#fff;padding:14px 18px;border-radius:12px;font-size:16px;font-weight:600;font-family:ui-monospace,Menlo,monospace}
  .join{flex:1;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;background:linear-gradient(#b3b1b1,#fff 40%)}
  .join .ring{width:64px;height:64px;border-radius:50%;overflow:hidden;position:relative;box-shadow:0 0 0 3px #fff}.join .dot{position:absolute;right:0;bottom:2px;width:12px;height:12px;border-radius:50%;background:#2ca44f;border:2px solid #fff}
  .join h3{margin:6px 0 0;font-size:20px}.join small{color:#777;font-size:14px}
  .bar{width:100%;height:6px;background:#e3e6ea;border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;width:8%;background:${accent};transition:width .5s}
  .pill{background:#f1f3f7;border-radius:20px;padding:14px 18px;text-align:center;font-size:14px;color:#444;width:100%}
  .pill.cam{display:flex;gap:10px;justify-content:space-between;border-radius:12px;font-size:13px}
  .call{flex:1;display:none;flex-direction:column;background:#000;position:relative;min-height:0}
  .top{position:absolute;top:10px;left:10px;right:10px;display:flex;justify-content:space-between;z-index:3}
  .chip{background:#0009;color:#fff;border-radius:8px;padding:6px 10px;font-size:13px;display:flex;gap:8px;align-items:center}
  .ib{background:#0009;color:#fff;width:34px;height:34px;border-radius:8px;font-size:16px}
  .stage{flex:1;position:relative;overflow:hidden;min-height:0;background:#e9e4df}
  .stage .av{width:100%;height:100%}.stage .av svg{height:100%}.stage video{width:100%;height:100%;object-fit:cover}
  .stage .photo-av img{object-fit:cover}
  .logo{position:absolute;right:10px;top:56px;height:28px;background:#fff;border-radius:4px;padding:2px 6px;z-index:2}
  .me{position:absolute;left:10px;top:50px;width:86px;height:100px;border-radius:14px;background:#1c1c24;border:2px solid #888;z-index:3;color:#fff;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6px;font-size:12px}
  .me .circ{width:46px;height:46px;border-radius:50%;background:#1a73e8;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600}
  .me.hot{box-shadow:0 0 0 3px #4ade80}
  .cap{position:absolute;left:12px;right:12px;bottom:12px;background:#000b;color:#fff;border-radius:10px;padding:8px 12px;font-size:14px;line-height:1.35;max-height:34%;overflow:auto;z-index:2;display:none}
  .cap.on{display:block}.cap .u{color:#9cc4ff}
  .ctl{background:#111;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 8px 8px;position:relative}
  .btns{display:flex;gap:16px;align-items:center}
  .rb{width:46px;height:46px;border-radius:50%;background:#555;color:#fff;font-size:19px}.rb.off{background:#fff;color:#c00}.rb.end{background:#c0392b;width:58px;border-radius:26px}
  .disc{color:#bbb;font-size:11px;text-align:center}
  .menu{position:absolute;right:10px;bottom:70px;background:#fff;border-radius:12px;box-shadow:0 6px 24px #0007;padding:8px;display:none;flex-direction:column;gap:6px;min-width:210px;z-index:5}
  .menu.open{display:flex}.menu button{background:#f2f2f6;padding:9px;border-radius:8px;text-align:left}.menu select,.menu input{width:100%;padding:8px;border:1px solid #ccd;border-radius:8px;font:inherit}
  .menu form{display:flex;gap:6px}.menu form button{background:${accent};color:#fff}
  </style>
  <div class="launch" part="launch"><button class="bub" aria-label="Chat with ${A.name}"><div class="av"></div></button><button class="dismiss" aria-label="Hide">✕</button></div>
  <div class="panel" role="dialog" aria-label="${A.name} video assistant">
    <div class="hd"><span class="brand"></span><button class="x" aria-label="Close">✕</button></div>
    <div class="intro"><div class="hero"><div class="av"></div></div>
      <div class="pitch"><p>${A.headline || 'Have Questions?'}</p><button class="talk">📹&nbsp; Talk to ${A.name}</button></div></div>
    <div class="join"><div class="ring"><div class="av" style="width:100%;height:100%"></div><span class="dot"></span></div>
      <h3>${A.name} is joining…</h3><small class="jmsg">Setting up your call…</small><div class="bar"><i></i></div>
      <div class="pill">${A.blurb || A.name + ' can help you find products, check stock and place orders.'}</div>
      <div class="pill cam"><span>🚫 Your camera is off by default</span><span style="color:#2ca44f">✔</span></div></div>
    <div class="call">
      <div class="top"><span class="chip"><b class="nm"></b> <span class="mic">🎤</span> <span>📶</span></span>
        <span><button class="ib mini" aria-label="Minimise">⤡</button> <button class="ib fs" aria-label="Fullscreen">⛶</button></span></div>
      <div class="me"><div class="circ">Y</div>You</div>
      <div class="stage"><div class="av" style="width:100%;height:100%"></div><div class="cap" aria-live="polite"></div></div>
      <div class="ctl"><div class="btns"><button class="rb mute" aria-label="Mute microphone">🎙</button><button class="rb end" aria-label="End call">📞</button><button class="rb more" aria-label="More">⋮</button></div>
        <div class="disc">AI can make mistakes. Check important info.</div>
        <div class="menu"><button class="tcap">Toggle captions</button><label style="font-size:12px">Language<select class="lng"></select></label>
          <form><input class="typed" placeholder="Type instead…" aria-label="Type a message"><button>Send</button></form></div></div>
    </div></div>`;
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  const panel = $('.panel'), launch = $('.launch');
  if (A.logo) $$('.brand').forEach(b => b.innerHTML = `<img src="${A.logo}" alt="">`); else $('.brand').innerHTML = `<b>${A.name}</b>`;
  if (A.logo) { const l = document.createElement('img'); l.src = A.logo; l.className = 'logo'; l.alt = ''; $('.stage').append(l); }
  $('.nm').textContent = A.name;
  Object.entries(cfg.languages).forEach(([k, v]) => $('.lng').add(new Option(v, k)));
  $('.lng').add(new Option('Auto-detect', 'auto'), 0); $('.lng').value = A.language || 'auto';

  // all static avatar renders (bubble, hero, join ring) + the live one on the call stage
  $$('.av').forEach(el => renderAvatar(el, A));
  const av = renderAvatar($('.stage .av'), A);
  $$('svg.svg-av').forEach(v => v.setAttribute('preserveAspectRatio', 'xMidYMid slice'));
  const show = v => { $('.intro').style.display = v === 'intro' ? '' : 'none'; $('.join').style.display = v === 'join' ? 'flex' : 'none'; $('.call').style.display = v === 'call' ? 'flex' : 'none'; };
  const setOpen = o => { panel.classList.toggle('open', o); launch.style.display = o ? 'none' : ''; };
  $('.bub').onclick = () => { setOpen(true); show('intro'); };
  $('.dismiss').onclick = () => host.remove();
  $('.x').onclick = () => { endCall(); setOpen(false); };

  // ---- call state ----
  let sessionId = null, listening = false, muted = false, rec = null, stream = null, heygen = null, speakingNow = false, ended = true, busy = false, capOn = true;
  const cap = $('.cap'); cap.classList.add('on');
  const caption = (who, text) => { cap.innerHTML = `<span class="${who === 'u' ? 'u' : ''}">${who === 'u' ? 'You: ' : ''}</span>`; cap.lastChild.append(document.createTextNode(text)); cap.scrollTop = 1e9; };
  $('.tcap').onclick = () => { capOn = !capOn; cap.classList.toggle('on', capOn); };
  $('.more').onclick = () => $('.menu').classList.toggle('open');
  $('.fs').onclick = () => panel.classList.toggle('full');
  $('.mini').onclick = () => { panel.classList.remove('full'); };

  $('.talk').onclick = async () => {
    show('join'); ended = false; const bar = $('.bar i'); let pct = 8; bar.style.width = pct + '%';
    const tick = setInterval(() => { pct = Math.min(90, pct + 12); bar.style.width = pct + '%'; }, 450);
    // mic permission (camera stays off); denial just means typed input
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { $('.jmsg').textContent = 'Microphone unavailable — you can type instead.'; }
    try { await startHeygen(); } catch (e) { console.warn('HeyGen unavailable, using built-in avatar:', e.message); }
    await new Promise(r => setTimeout(r, 900));
    clearInterval(tick); bar.style.width = '100%'; await new Promise(r => setTimeout(r, 250));
    if (ended) return;
    show('call'); startListening();
    greet();
  };
  async function startHeygen() {
    if (A.provider !== 'heygen' || !cfg.providers.heygen.avatar || !A.heygenAvatarId) return;
    const { token, error } = await fetch(origin + '/api/realtime/heygen', { method: 'POST' }).then(r => r.json());
    if (error) throw new Error(error);
    const m = await import('https://esm.sh/@heygen/streaming-avatar@2');
    const h = new m.default({ token });
    h.on(m.StreamingEvents.STREAM_READY, e => { const v = document.createElement('video'); v.autoplay = true; v.playsInline = true; v.srcObject = e.detail; $('.stage .av').replaceChildren(v); });
    h.on(m.StreamingEvents.AVATAR_START_TALKING, () => { speakingNow = true; stopListening(); });
    h.on(m.StreamingEvents.AVATAR_STOP_TALKING, () => { speakingNow = false; startListening(); });
    await h.createStartAvatar({ avatarName: A.heygenAvatarId, quality: m.AvatarQuality.Medium, language: $('.lng').value === 'auto' ? 'en' : $('.lng').value });
    heygen = h;
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function startListening() {
    if (!SR || !stream || muted || ended || speakingNow || listening) return;
    rec = new SR(); rec.continuous = false; rec.interimResults = true;
    rec.lang = $('.lng').value === 'auto' ? (navigator.language || 'en-US') : speechLang($('.lng').value);
    rec.onstart = () => { listening = true; $('.me').classList.add('hot'); };
    rec.onresult = e => { const r = e.results[e.results.length - 1]; caption('u', r[0].transcript); if (r.isFinal) say(r[0].transcript); };
    rec.onend = rec.onerror = () => { listening = false; $('.me').classList.remove('hot'); if (!busy && !speakingNow && !muted && !ended) setTimeout(startListening, 250); };
    try { rec.start(); } catch {}
  }
  function stopListening() { try { rec && rec.abort(); } catch {} listening = false; $('.me').classList.remove('hot'); }
  $('.mute').onclick = () => { muted = !muted; $('.mute').classList.toggle('off', muted); $('.mic').textContent = muted ? '🔇' : '🎤'; muted ? stopListening() : startListening(); };

  async function reply(text) {
    busy = true; stopListening(); caption('b', '…');
    try {
      const r = await fetch(origin + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, sessionId, avatarId: A.id, provider: A.provider, language: $('.lng').value }) }).then(r => r.json());
      if (r.error) throw new Error(r.error);
      sessionId = r.sessionId; caption('b', r.reply); busy = false; talk(r.reply, r.lang);
    } catch (e) { busy = false; caption('b', 'Sorry, something went wrong. ' + e.message); startListening(); }
  }
  const say = t => { if (t.trim()) { caption('u', t); reply(t); } };
  function talk(text, lang) {
    if (heygen) { heygen.speak({ text, task_type: 'repeat' }).catch(() => {}); return; }
    speakingNow = true; speak(text, lang, A.voice, av, () => { speakingNow = false; startListening(); });
    setTimeout(() => { if (speakingNow && !speechSynthesis.speaking) { speakingNow = false; startListening(); } }, 1500); // no TTS voice available
  }
  const greet = () => reply('hello');
  $('.menu form').onsubmit = e => { e.preventDefault(); const i = $('.typed'); const t = i.value; i.value = ''; $('.menu').classList.remove('open'); say(t); };

  function endCall() {
    ended = true; stopListening(); speechSynthesis && speechSynthesis.cancel(); av.speaking(false);
    stream && stream.getTracks().forEach(t => t.stop()); stream = null;
    if (heygen) { heygen.stopAvatar().catch(() => {}); heygen = null; renderAvatar($('.stage .av'), A); }
    sessionId = null; muted = false; $('.mute').classList.remove('off'); $('.menu').classList.remove('open'); panel.classList.remove('full'); show('intro');
  }
  $('.end').onclick = endCall;
  show('intro');
  window.ChatCartProWidget = { open: () => { setOpen(true); show('intro'); } };
})();
