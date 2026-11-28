const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateTotals } = require('../src/money');

const lines = [
  { unitPrice: 180, quantity: 2 },
  { unitPrice: 30, quantity: 1 },
];

test('tax is rounded to whole shillings', () => {
  assert.deepEqual(calculateTotals(lines, 16), { subtotal: 390, tax: 62, total: 452 });
  assert.deepEqual(calculateTotals(lines, 8), { subtotal: 390, tax: 31, total: 421 });
});

test('a tax rate of 0 adds nothing', () => {
  assert.deepEqual(calculateTotals(lines, 0), { subtotal: 390, tax: 0, total: 390 });
});

test('halves round up', () => {
  assert.equal(calculateTotals([{ unitPrice: 50, quantity: 1 }], 5).tax, 3);
});

test('an empty order totals zero', () => {
  assert.deepEqual(calculateTotals([], 16), { subtotal: 0, tax: 0, total: 0 });
});