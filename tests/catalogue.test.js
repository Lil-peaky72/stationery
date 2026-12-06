import test from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOf, cartToOrderItems, rowToProduct, syncCart } from '../src/lib/catalogue.js';
test('rowToProduct maps database fields to storefront shape', () => { assert.deepEqual(rowToProduct({ id: 'p1', name: 'Notebook', category: null, price: '2500', detail: null, image_url: null, icon: null, tag: null, sort_order: 4 }), { id: 'p1', name: 'Notebook', category: 'Other', price: 2500, detail: '', image: undefined, icon: '🛍️', tag: '', order: 4 }); });
test('categoriesOf returns All and sorted unique categories', () => { assert.deepEqual(categoriesOf([{ category: 'Writing' }, { category: 'Books' }, { category: 'Books' }]), ['All', 'Books', 'Writing']); });
test('syncCart refreshes product data and removes inactive products', () => { const cart = [{ id: 'p1', name: 'Old', price: 100, quantity: 2 }, { id: 'p2', quantity: 1 }]; assert.deepEqual(syncCart(cart, [{ id: 'p1', name: 'New', price: 150 }]), [{ id: 'p1', name: 'New', price: 150, quantity: 2 }]); });
test('cartToOrderItems sends only product IDs and quantities', () => { assert.deepEqual(cartToOrderItems([{ id: 'p1', name: 'Notebook', price: 2500, quantity: 3 }]), [{ id: 'p1', quantity: 3 }]); });
