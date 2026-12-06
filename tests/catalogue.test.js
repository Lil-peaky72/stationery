import test from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOf, cartToOrderItems, rowToProduct, syncCart } from '../src/lib/catalogue.js';
test('rowToProduct maps database fields to storefront shape', () => { assert.deepEqual(rowToProduct({ id: 'p1', name: 'Notebook', category: null, price: '2500', detail: null, image_url: null, icon: null, tag: null, sort_order: 4 }), { id: 'p1', name: 'Notebook', category: 'Other', price: 2500, detail: '', image: undefined, icon: '🛍️', tag: '', order: 4 }); });
test('categoriesOf returns All and sorted unique categories', () => { assert.deepEqual(categoriesOf([{ category: 'Writing' }, { category: 'Books' }, { category: 'Books' }]), ['All', 'Books', 'Writing']); });
test('syncCart refreshes product data and removes inactive products', () => { const cart = [{ id: 'p1', name: 'Old', price: 100, quantity: 2 }, { id: 'p2', quantity: 1 }]; assert.deepEqual(syncCart(cart, [{ id: 'p1', name: 'New', price: 150 }]), [{ id: 'p1', name: 'New', price: 150, quantity: 2 }]); });
test('cartToOrderItems sends only product IDs and quantities', () => { assert.deepEqual(cartToOrderItems([{ id: 'p1', name: 'Notebook', price: 2500, quantity: 3 }]), [{ id: 'p1', quantity: 3 }]); });

import { loadCatalogue } from '../src/lib/catalogue.js';

test('loadCatalogue returns database products when available', async () => {
  const query = { select() { return this; }, eq() { return this; }, order() { return this; }, then(resolve, reject) { return Promise.resolve({ data: [{ id: 'p1', name: 'Notebook', category: 'Books', price: 1000, sort_order: 1 }], error: null }).then(resolve, reject); } };
  const result = await loadCatalogue({ from: () => query });
  assert.equal(result.ok, true);
  assert.equal(result.products[0].name, 'Notebook');
});

test('loadCatalogue reports errors instead of substituting stale fallback prices', async () => {
  const query = { select() { return this; }, eq() { return this; }, order() { return this; }, then(resolve, reject) { return Promise.resolve({ data: null, error: new Error('offline') }).then(resolve, reject); } };
  const result = await loadCatalogue({ from: () => query });
  assert.deepEqual(result, { products: [], ok: false });
});
