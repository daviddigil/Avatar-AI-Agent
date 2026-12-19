// Generic connector for ANY platform (Magento, BigCommerce, custom backends...) via a small REST contract:
//   GET  {baseUrl}/products?q=   -> [{id,title,price,currency,stock}]
//   GET  {baseUrl}/products/:id  -> {id,...}
//   POST {baseUrl}/orders        -> {id,status,total,currency,checkoutUrl}
//   GET  {baseUrl}/orders/:id
export function createCustomStore({ baseUrl, apiKey }) {
  const call = async (path, opts = {}) => {
    const r = await fetch(baseUrl.replace(/\/$/, '') + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Store ${r.status}`);
    return r.json();
  };
  return {
    type: 'custom',
    searchProducts: q => call(`/products?q=${encodeURIComponent(q || '')}`),
    getProduct: id => call(`/products/${encodeURIComponent(id)}`),
    createOrder: body => call('/orders', { method: 'POST', body: JSON.stringify(body) }),
    getOrder: id => call(`/orders/${encodeURIComponent(id)}`),
  };
}
