// Shopify Admin REST API connector. Needs: domain (mystore.myshopify.com) + admin access token.
export function createShopifyStore({ domain, accessToken, apiVersion = '2024-10' }) {
  const base = `https://${domain}/admin/api/${apiVersion}`;
  const call = async (path, opts = {}) => {
    const r = await fetch(base + path, { ...opts, headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' } });
    if (!r.ok) throw new Error(`Shopify ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  const map = (p) => p.variants.map(v => ({
    id: String(v.id), sku: v.sku, title: p.variants.length > 1 ? `${p.title} - ${v.title}` : p.title,
    price: +v.price, currency: 'store', stock: v.inventory_quantity ?? null, url: `https://${domain}/products/${p.handle}`,
  }));
  return {
    type: 'shopify',
    async searchProducts(q = '') {
      const d = await call(`/products.json?limit=20&status=active${q ? `&title=${encodeURIComponent(q)}` : ''}`);
      let res = d.products.flatMap(map);
      if (!res.length && q) res = (await call('/products.json?limit=50&status=active')).products.flatMap(map)
        .filter(p => q.toLowerCase().split(/\s+/).some(t => p.title.toLowerCase().includes(t)));
      return res;
    },
    async getProduct(id) {
      const { variant } = await call(`/variants/${id}.json`);
      const { product } = await call(`/products/${variant.product_id}.json`);
      return map(product).find(v => v.id === String(id));
    },
    async createOrder({ items, customer }) {
      // Draft order -> customer gets a secure Shopify checkout link (no card data touches the agent).
      const { draft_order } = await call('/draft_orders.json', { method: 'POST', body: JSON.stringify({ draft_order: {
        line_items: items.map(i => ({ variant_id: +i.productId, quantity: +i.quantity || 1 })),
        email: customer?.email, note: 'Created by ChatCartPro Avatar Agent',
      } }) });
      return { id: String(draft_order.id), status: 'awaiting_payment', total: +draft_order.total_price, currency: draft_order.currency, checkoutUrl: draft_order.invoice_url };
    },
    async getOrder(id) {
      try { const { order } = await call(`/orders/${id}.json`); return { id: String(order.id), status: order.fulfillment_status || order.financial_status, total: +order.total_price, currency: order.currency }; }
      catch { return null; }
    },
  };
}
