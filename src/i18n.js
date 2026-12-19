// Lightweight language detection + reply templates for the offline/rule-based brain.
// LLM providers reply natively in the customer's language; this is the zero-key fallback.
const SCRIPTS = [
  ['hi', /[\u0900-\u097F]/], ['ar', /[\u0600-\u06FF]/], ['zh', /[\u4E00-\u9FFF]/], ['ja', /[\u3040-\u30FF]/],
  ['ko', /[\uAC00-\uD7AF]/], ['ru', /[\u0400-\u04FF]/], ['ta', /[\u0B80-\u0BFF]/], ['ml', /[\u0D00-\u0D7F]/],
];
const WORDS = {
  es: /\b(hola|quiero|comprar|tienes|tienen|precio|gracias|pedido|zapatos|cuánto|por favor|stock|hay)\b/i,
  fr: /\b(bonjour|je veux|acheter|avez|prix|merci|commande|chaussures|combien|s'il vous plaît)\b/i,
  de: /\b(hallo|ich möchte|kaufen|haben sie|preis|danke|bestellung|schuhe|wie viel|bitte)\b/i,
  pt: /\b(olá|ola|quero|comprar|vocês têm|preço|obrigado|pedido|sapatos|quanto)\b/i,
};
export function detectLanguage(text = '') {
  for (const [l, re] of SCRIPTS) if (re.test(text)) return l;
  for (const [l, re] of Object.entries(WORDS)) if (re.test(text)) return l;
  return 'en';
}
export const LANGS = { en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', pt: 'Português', hi: 'हिन्दी', ar: 'العربية', zh: '中文', ja: '日本語', ko: '한국어', ru: 'Русский', ta: 'தமிழ்', ml: 'മലയാളം' };

const T = {
  en: { hi: 'Hi! I\'m {name}. I can find products, check stock and place orders for you. What are you looking for?', found: 'Here\'s what I found:', none: 'Sorry, I couldn\'t find matching products. Try another keyword?', inStock: 'in stock', out: 'out of stock', ordered: 'Your order {id} is confirmed! Total: {total} {cur}.', ask: 'Which product would you like to order? Say e.g. "order 2 of p1".', status: 'Order {id} status: {status}.', noOrder: 'I couldn\'t find order {id}.', checkout: 'Complete payment here: {url}' },
  es: { hi: '¡Hola! Soy {name}. Puedo buscar productos, ver el stock y hacer pedidos. ¿Qué buscas?', found: 'Esto es lo que encontré:', none: 'Lo siento, no encontré productos. ¿Probamos otra palabra?', inStock: 'en stock', out: 'agotado', ordered: '¡Tu pedido {id} está confirmado! Total: {total} {cur}.', ask: '¿Qué producto quieres pedir? Di por ejemplo "pedir 2 de p1".', status: 'Estado del pedido {id}: {status}.', noOrder: 'No encontré el pedido {id}.', checkout: 'Completa el pago aquí: {url}' },
  fr: { hi: 'Bonjour ! Je suis {name}. Je peux trouver des produits, vérifier le stock et passer commande. Que cherchez-vous ?', found: 'Voici ce que j\'ai trouvé :', none: 'Désolé, aucun produit trouvé. Un autre mot-clé ?', inStock: 'en stock', out: 'en rupture', ordered: 'Votre commande {id} est confirmée ! Total : {total} {cur}.', ask: 'Quel produit voulez-vous commander ? Ex : "commander 2 de p1".', status: 'Statut de la commande {id} : {status}.', noOrder: 'Commande {id} introuvable.', checkout: 'Finalisez le paiement ici : {url}' },
  de: { hi: 'Hallo! Ich bin {name}. Ich finde Produkte, prüfe den Bestand und gebe Bestellungen auf. Was suchen Sie?', found: 'Das habe ich gefunden:', none: 'Leider keine passenden Produkte. Anderes Stichwort?', inStock: 'auf Lager', out: 'ausverkauft', ordered: 'Ihre Bestellung {id} ist bestätigt! Summe: {total} {cur}.', ask: 'Welches Produkt möchten Sie bestellen? z.B. "bestellen 2 von p1".', status: 'Status der Bestellung {id}: {status}.', noOrder: 'Bestellung {id} nicht gefunden.', checkout: 'Hier bezahlen: {url}' },
  pt: { hi: 'Olá! Sou {name}. Posso procurar produtos, verificar estoque e fazer pedidos. O que procura?', found: 'Encontrei isto:', none: 'Desculpe, nenhum produto encontrado.', inStock: 'em estoque', out: 'esgotado', ordered: 'Seu pedido {id} foi confirmado! Total: {total} {cur}.', ask: 'Qual produto deseja pedir?', status: 'Status do pedido {id}: {status}.', noOrder: 'Pedido {id} não encontrado.', checkout: 'Pague aqui: {url}' },
  hi: { hi: 'नमस्ते! मैं {name} हूँ। मैं उत्पाद खोज सकता हूँ, स्टॉक देख सकता हूँ और ऑर्डर कर सकता हूँ। आप क्या ढूंढ रहे हैं?', found: 'मुझे ये मिला:', none: 'माफ़ कीजिए, कोई उत्पाद नहीं मिला।', inStock: 'स्टॉक में', out: 'स्टॉक खत्म', ordered: 'आपका ऑर्डर {id} कन्फर्म हो गया! कुल: {total} {cur}.', ask: 'आप कौन सा उत्पाद ऑर्डर करना चाहेंगे?', status: 'ऑर्डर {id} की स्थिति: {status}.', noOrder: 'ऑर्डर {id} नहीं मिला।', checkout: 'यहाँ भुगतान करें: {url}' },
  ar: { hi: 'مرحباً! أنا {name}. يمكنني البحث عن المنتجات والتحقق من المخزون وتقديم الطلبات. عمّ تبحث؟', found: 'هذا ما وجدته:', none: 'عذراً، لم أجد منتجات.', inStock: 'متوفر', out: 'غير متوفر', ordered: 'تم تأكيد طلبك {id}! المجموع: {total} {cur}.', ask: 'ما المنتج الذي تريد طلبه؟', status: 'حالة الطلب {id}: {status}.', noOrder: 'لم أجد الطلب {id}.', checkout: 'أكمل الدفع هنا: {url}' },
};
export function t(lang, key, vars = {}) {
  const s = (T[lang] || T.en)[key] || T.en[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
