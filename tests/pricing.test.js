import test from 'node:test';
import assert from 'node:assert/strict';
import { clampInt, formatTZS, mergePrices, priceOrder } from '../src/lib/pricing.js';
test('formatTZS formats whole Tanzanian shillings', () => { assert.equal(formatTZS(18000), 'TZS 18,000'); assert.equal(formatTZS('x'), 'TZS 0'); });
test('clampInt bounds values and falls back for invalid input', () => { assert.equal(clampInt('12.9', 1, 20, 3), 12); assert.equal(clampInt(50, 1, 20, 3), 20); assert.equal(clampInt('x', 1, 20, 3), 3); });
test('mergePrices accepts known non-negative prices only', () => { assert.deepEqual(mergePrices([{ key: 'print_bw', price: '150' }, { key: 'unknown', price: 999 }, { key: 'binding', price: -1 }]), { print_bw: 150, print_colour: 200, copy: 100, form_page: 200, binding: 500 }); });
test('priceOrder calculates pages, copies and optional binding', () => { const q = priceOrder({ orderType: 'Printing', pages: 10, copies: 2, colourMode: 'Colour', addBinding: true }); assert.equal(q.ready, true); assert.equal(q.total, 5000); assert.equal(q.lines.length, 2); });
test('priceOrder rejects page orders without pages', () => { assert.deepEqual(priceOrder({ orderType: 'Printing', pages: 0, copies: 1, colourMode: 'Black & white' }), { ready: false, lines: [], total: 0 }); });
test('binding-only order uses copies as documents', () => { assert.equal(priceOrder({ orderType: 'Binding & finishing', pages: 0, copies: 3 }).total, 1500); });
