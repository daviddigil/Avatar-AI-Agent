import { chatCompletion, llmConfig } from './llm.js';
import { detectLanguage, t, LANGS } from './i18n.js';

export const TOOLS = [
  { type: 'function', function: { name: 'search_products', description: 'Search the store catalog. Returns products with id, title, price, stock.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Keywords, translated to English if possible' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'check_stock', description: 'Get live stock and price for one product id.', parameters: { type: 'object', properties: { productId: { type: 'string' } }, required: ['productId'] } } },
  { type: 'function', function: { name: 'create_order', description: 'Place an order. ONLY call after the customer explicitly confirmed items, quantities and total.', parameters: { type: 'object', properties: {
    items: { type: 'array', items: { type: 'object', properties: { productId: { type: 'string' }, quantity: { type: 'integer' } }, required: ['productId', 'quantity'] } },
    customer: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, address: { type: 'string' } } } }, required: ['items'] } } },
  { type: 'function', function: { name: 'order_status', description: 'Look up an existing order by id.', parameters: { type: 'object', properties: { orderId: { type: 'string' } }, required: ['orderId'] } } },
];

export async function runTool(store, name, args) {
  try {
    switch (name) {
      case 'search_products': return (await store.searchProducts(args.query)).slice(0, 8);
      case 'check_stock': return (await store.getProduct(args.productId)) || { error: 'not found' };
      case 'create_order': return await store.createOrder(args);
      case 'order_status': return (await store.getOrder(args.orderId)) || { error: 'not found' };
      default: return { error: `unknown tool ${name}` };
    }
  } catch (e) { return { error: e.message }; }
}

const systemPrompt = (avatar) => `You are ${avatar.name}, a friendly ${avatar.persona || 'shopping assistant'} avatar for an online store (ChatCartPro).
- ALWAYS reply in the same language the customer writes or speaks in (${Object.values(LANGS).join(', ')}, or any other).
- Use tools for every product, stock, price and order fact. Never invent products, prices or stock.
- Before create_order, summarise items, quantities and total and get an explicit "yes". Ask for name and email if missing.
- If a checkoutUrl is returned, give it to the customer to pay securely. Never ask for card numbers.
- Keep answers short and natural: they are spoken aloud by an avatar (max ~3 sentences, no markdown tables).
${avatar.instructions ? `Store instructions: ${avatar.instructions}` : ''}`;

// ---- LLM brain (OpenAI / Gemini / self-hosted) ----
async function llmTurn(cfg, session, store, avatar) {
  const msgs = [{ role: 'system', content: systemPrompt(avatar) }, ...session.history.slice(-20)];
  const actions = [];
  for (let i = 0; i < 5; i++) {
    const m = await chatCompletion(cfg, msgs, TOOLS);
    msgs.push(m);
    if (!m.tool_calls?.length) { session.history.push({ role: 'assistant', content: m.content || '' }); return { reply: m.content || '', actions }; }
    for (const tc of m.tool_calls) {
      const args = JSON.parse(tc.function.arguments || '{}');
      const result = await runTool(store, tc.function.name, args);
      actions.push({ tool: tc.function.name, args, result });
      msgs.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) });
    }
  }
  return { reply: '…', actions };
}

// ---- Rule-based brain: zero keys, still fully functional for demos & tests ----
const fmt = (lang, p) => `• ${p.title} (${p.id}) — ${p.price} ${p.currency}, ${p.stock === 0 ? t(lang, 'out') : `${p.stock ?? ''} ${t(lang, 'inStock')}`.trim()}`;
async function ruleTurn(text, lang, session, store, avatar) {
  const actions = [];
  const call = async (tool, args) => { const r = await runTool(store, tool, args); actions.push({ tool, args, result: r }); return r; };
  const low = text.toLowerCase();
  const orderId = text.match(/\bORD-\d+\b/i)?.[0];
  if (orderId) {
    const o = await call('order_status', { orderId });
    return { reply: o.error ? t(lang, 'noOrder', { id: orderId }) : t(lang, 'status', { id: o.id, status: o.status }), actions };
  }
  if (/\b(order|buy|purchase|pedir|comprar|commander|acheter|bestellen|kaufen)\b|ऑर्डर|خريد|اطلب/i.test(low)) {
    const qty = parseInt(low.match(/\b(\d+)\b/)?.[1] || '1', 10);
    let pid = low.match(/\bp\d+\b/)?.[0];
    if (!pid) {
      const found = await call('search_products', { query: text });
      pid = found.length === 1 ? found[0].id : (found.length && session.lastProducts?.length === 1 ? session.lastProducts[0] : (found[0]?.id && !/^(order|buy)\s*$/.test(low) ? found[0].id : null));
    }
    if (!pid) return { reply: t(lang, 'ask'), actions };
    const o = await call('create_order', { items: [{ productId: pid, quantity: qty }], customer: session.customer });
    if (o.error) return { reply: o.error, actions };
    return { reply: t(lang, 'ordered', { id: o.id, total: o.total, cur: o.currency }) + (o.checkoutUrl ? ' ' + t(lang, 'checkout', { url: o.checkoutUrl }) : ''), actions };
  }
  if (/^(hi|hello|hey|hola|bonjour|hallo|olá|ola|नमस्ते|مرحبا)\b/i.test(low.trim()) && low.length < 20) return { reply: t(lang, 'hi', { name: avatar.name }), actions };
  const found = await call('search_products', { query: text });
  session.lastProducts = found.map(p => p.id);
  if (!found.length) return { reply: t(lang, 'none'), actions };
  return { reply: `${t(lang, 'found')}\n${found.slice(0, 5).map(p => fmt(lang, p)).join('\n')}`, actions };
}

export async function agentTurn({ text, session, store, avatar, provider, env = process.env, langOverride }) {
  const lang = langOverride && langOverride !== 'auto' ? langOverride : detectLanguage(text);
  session.history.push({ role: 'user', content: text });
  const cfg = llmConfig(provider, env);
  if (cfg) {
    try { return { ...(await llmTurn(cfg, session, store, avatar)), lang, brain: `llm:${cfg.model}` }; }
    catch (e) { console.error('LLM failed, falling back to rules:', e.message); }
  }
  const r = await ruleTurn(text, lang, session, store, avatar);
  session.history.push({ role: 'assistant', content: r.reply });
  return { ...r, lang, brain: 'rules' };
}
