import { createMockStore } from './mock.js';
import { createShopifyStore } from './shopify.js';
import { createWooStore } from './woocommerce.js';
import { createCustomStore } from './custom.js';

export function createStore(cfg = {}) {
  switch (cfg.type) {
    case 'shopify': return createShopifyStore(cfg);
    case 'woocommerce': return createWooStore(cfg);
    case 'custom': return createCustomStore(cfg);
    default: return createMockStore();
  }
}
export const STORE_TYPES = ['mock', 'shopify', 'woocommerce', 'custom'];
