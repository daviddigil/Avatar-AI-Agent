// Self-hosted animated avatar: SVG face (or uploaded photo) with lip-sync driven by browser TTS.
export function renderAvatar(el, a) {
  const L = { skin: '#f1c27d', hair: '#3b2a20', shirt: '#6c5ce7', bg: '#eef0ff', ...(a.look || {}) };
  if (a.photo) {
    el.innerHTML = `<div class="photo-av" style="background:${L.bg}"><img src="${a.photo}" alt="${a.name}"><div class="mouth-bar"></div></div>`;
  } else {
    el.innerHTML = `<svg viewBox="0 0 200 220" class="svg-av" role="img" aria-label="${a.name}">
      <rect width="200" height="220" rx="24" fill="${L.bg}"/>
      <path d="M30 220c5-45 35-60 70-60s65 15 70 60z" fill="${L.shirt}"/>
      <rect x="85" y="130" width="30" height="35" fill="${L.skin}"/>
      <ellipse cx="100" cy="95" rx="48" ry="56" fill="${L.skin}"/>
      <path d="M52 90c0-40 20-58 48-58s48 18 48 58c-8-22-25-30-48-30s-40 8-48 30z" fill="${L.hair}"/>
      <g class="eyes"><ellipse cx="82" cy="98" rx="5" ry="6" fill="#222"/><ellipse cx="118" cy="98" rx="5" ry="6" fill="#222"/></g>
      <ellipse class="mouth" cx="100" cy="128" rx="12" ry="3" fill="#a33"/>
    </svg>`;
  }
  const mouth = el.querySelector('.mouth, .mouth-bar');
  let timer;
  return {
    speaking(on) {
      clearInterval(timer); el.classList.toggle('talking', on);
      if (!on) { mouth.style.transform = ''; return; }
      timer = setInterval(() => { mouth.style.transform = `scaleY(${1 + Math.random() * 3.5})`; }, 110);
    },
  };
}

const VOICE_LANG = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', hi: 'hi-IN', ar: 'ar-SA', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', ru: 'ru-RU', ta: 'ta-IN', ml: 'ml-IN' };
export const speechLang = l => VOICE_LANG[l] || 'en-US';

export function speak(text, lang, gender, av, onEnd) {
  if (!('speechSynthesis' in window)) { onEnd && onEnd(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/https?:\S+/g, '').replace(/[•\n]/g, ' '));
  u.lang = speechLang(lang);
  const voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith(u.lang.slice(0, 2)));
  u.voice = voices.find(v => new RegExp(gender === 'male' ? 'male|david|daniel|guy' : 'female|samantha|zira|google', 'i').test(v.name)) || voices[0] || null;
  u.onstart = () => av.speaking(true); u.onend = u.onerror = () => { av.speaking(false); onEnd && onEnd(); };
  speechSynthesis.speak(u);
}
