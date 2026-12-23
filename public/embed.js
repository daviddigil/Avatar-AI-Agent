(() => {
  const script = document.currentScript, origin = new URL(script.src).origin, agent = script.dataset.agent || 'demo';
  function mount() {
  const host = document.createElement('div'), shadow = host.attachShadow({ mode: 'open' });
  const position=script.dataset.position==='left'?'left':'right';
  const label=(script.dataset.label||'Talk to our AI Avatar Agent').slice(0,80);
  host.style.cssText = 'position:fixed;'+position+':18px;bottom:18px;z-index:2147483646;'; document.body.append(host);
  const launcher = document.createElement('button'); launcher.textContent = label; launcher.style.cssText = 'cursor:pointer;border:0;background:#ccff00;color:#101600;padding:15px 20px;border-radius:30px;font:700 14px system-ui;box-shadow:0 5px 20px #0004'; launcher.setAttribute('aria-expanded','false'); shadow.append(launcher);
  const panel = document.createElement('div'); panel.style.cssText = 'display:none;position:fixed;'+position+':12px;bottom:12px;width:min(850px,calc(100vw - 24px));height:min(680px,calc(100dvh - 24px));border-radius:18px;overflow:hidden;box-shadow:0 14px 50px #0008;background:#0b0f0d'; shadow.append(panel);
  const close = document.createElement('button'); close.textContent = 'Close'; close.style.cssText = 'position:absolute;z-index:2;right:12px;top:8px;cursor:pointer;border:1px solid #667;color:white;background:#131b16;padding:8px;border-radius:8px'; panel.append(close);
  let frame;
  launcher.onclick = () => { frame = document.createElement('iframe'); frame.src = `${origin}/call.html?agent=${encodeURIComponent(agent)}`; frame.title = 'ChatCartPro AI Avatar Agent'; frame.allow = 'microphone; autoplay'; frame.style.cssText = 'border:0;width:100%;height:100%'; panel.append(frame); panel.style.display = 'block'; launcher.style.display = 'none'; launcher.setAttribute('aria-expanded','true'); close.focus(); };
  close.onclick = () => { frame?.remove(); panel.style.display = 'none'; launcher.style.display = ''; launcher.setAttribute('aria-expanded','false'); launcher.focus(); };
  }
  if(document.body) mount(); else document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
