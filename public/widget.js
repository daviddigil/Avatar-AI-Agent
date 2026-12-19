// Embed: <script src="https://YOUR-HOST/widget.js" data-avatar="default"></script>
(() => {
  const s = document.currentScript, origin = new URL(s.src).origin, id = s.dataset.avatar || 'default';
  const btn = document.createElement('button');
  btn.textContent = '💬'; btn.setAttribute('aria-label', 'Chat with our shopping assistant');
  btn.style.cssText = 'position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;border:0;background:#6c5ce7;color:#fff;font-size:26px;box-shadow:0 4px 16px #0003;cursor:pointer;z-index:2147483646';
  const frame = document.createElement('iframe');
  frame.src = `${origin}/?avatar=${encodeURIComponent(id)}&embed=1`; frame.allow = 'microphone; autoplay';
  frame.style.cssText = 'position:fixed;right:20px;bottom:90px;width:min(420px,95vw);height:min(720px,80vh);border:0;border-radius:16px;box-shadow:0 8px 32px #0004;display:none;z-index:2147483647;background:#fff';
  btn.onclick = () => { frame.style.display = frame.style.display === 'none' ? 'block' : 'none'; };
  document.body.append(frame, btn);
})();
