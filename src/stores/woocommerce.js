// WooCommerce REST API v3 connector. Needs: url + consumer key/secret.
export function createWooStore({ url, consumerKey, consumerSecret }) {
  const auth = 'Basic ' + Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const call = async (path, opts = {}) => {
    const r = await fetch(`${url.replace(/\/$/, '')}/wp-json/wc/v3${path}`, { ...opts, headers: { Authorization: auth, 'Content-Type': 'application/json' } });
    if (!r.ok) throw new Error(`WooCommerce ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  const map = p => ({ id: String(p.id), sku: p.sku, title: p.name, price: +p.price, currency: 'store',
    stock: p.manage_stock ? p.stock_quantity : (p.stock_status === 'instock' ? null : 0), url: p.permalink });
  return {
    type: 'woocommerce',
    async searchProducts(q = '') { return (await call(`/products?per_page=20&search=${encodeURIComponent(q)}`)).map(map); },
    async getProduct(id) { return map(await call(`/products/${id}`)); },
    async createOrder({ items, customer }) {
      const o = await call('/orders', { method: 'POST', body: JSON.stringify({
        status: 'pending', set_paid: false,
        billing: { first_name: customer?.name || '', email: customer?.email || '', phone: customer?.phone || '' },
        line_items: items.map(i => ({ product_id: +i.productId, quantity: +i.quantity || 1 })),
      }) });
      return { id: String(o.id), status: o.status, total: +o.total, currency: o.currency, checkoutUrl: o.payment_url };
    },
    async getOrder(id) { try { const o = await call(`/orders/${id}`); return { id: String(o.id), status: o.status, total: +o.total, currency: o.currency }; } catch { return null; } },
  };
}
