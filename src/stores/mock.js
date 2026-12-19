// Built-in demo store so the agent works end-to-end with zero configuration.
const seed = () => ([
  { id: 'p1', sku: 'TSHIRT-BLK-M', title: 'Classic Black T-Shirt', price: 19.99, currency: 'USD', stock: 42, tags: ['tshirt', 'shirt', 'black', 'clothing', 'camiseta', 'chemise'] },
  { id: 'p2', sku: 'SNEAKER-WHT-42', title: 'White Running Sneakers', price: 79.0, currency: 'USD', stock: 5, tags: ['shoes', 'sneakers', 'running', 'zapatos', 'chaussures', 'schuhe'] },
  { id: 'p3', sku: 'MUG-CER-01', title: 'Ceramic Coffee Mug', price: 12.5, currency: 'USD', stock: 0, tags: ['mug', 'coffee', 'kitchen', 'taza', 'tasse'] },
  { id: 'p4', sku: 'HEADPH-BT-01', title: 'Wireless Bluetooth Headphones', price: 129.0, currency: 'USD', stock: 17, tags: ['headphones', 'audio', 'bluetooth', 'auriculares', 'casque', 'kopfhörer'] },
  { id: 'p5', sku: 'BAG-LTH-01', title: 'Leather Backpack', price: 149.0, currency: 'USD', stock: 8, tags: ['bag', 'backpack', 'leather', 'mochila', 'sac'] },
]);

export function createMockStore() {
  let products = seed();
  const orders = new Map();
  let n = 1000;
  return {
    type: 'mock',
    async searchProducts(q = '') {
      const terms = q.toLowerCase().split(/\W+/u).filter(t => t.length > 2);
      if (!terms.length) return products;
      return products.filter(p => terms.some(t => p.title.toLowerCase().includes(t) || p.tags.some(g => g.includes(t) || t.includes(g))));
    },
    async getProduct(idOrSku) {
      return products.find(p => p.id === idOrSku || p.sku === idOrSku) || null;
    },
    async createOrder({ items, customer }) {
      const lines = [];
      for (const it of items) {
        const p = await this.getProduct(it.productId);
        if (!p) throw new Error(`Unknown product ${it.productId}`);
        const qty = Math.max(1, parseInt(it.quantity || 1, 10));
        if (p.stock < qty) throw new Error(`Only ${p.stock} of "${p.title}" in stock`);
        lines.push({ p, qty });
      }
      lines.forEach(({ p, qty }) => { p.stock -= qty; });
      const id = `ORD-${++n}`;
      const order = {
        id, status: 'confirmed', customer: customer || {},
        items: lines.map(({ p, qty }) => ({ productId: p.id, title: p.title, quantity: qty, price: p.price })),
        total: +lines.reduce((s, { p, qty }) => s + p.price * qty, 0).toFixed(2),
        currency: lines[0]?.p.currency || 'USD',
        checkoutUrl: null,
      };
      orders.set(id, order);
      return order;
    },
    async getOrder(id) { return orders.get(String(id).toUpperCase()) || null; },
    reset() { products = seed(); orders.clear(); },
  };
}
