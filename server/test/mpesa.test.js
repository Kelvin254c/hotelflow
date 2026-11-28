const test = require('node:test');
const assert = require('node:assert/strict');
const { computeNeeds, deductStock, restoreStock, StockError } = require('../src/stock');

// A tiny in-memory stand-in for the database, so these tests need no PostgreSQL
function fakeDb({ stock, recipes, orderItems = [], movements = [] }) {
  return {
    recipe: {
      async findMany({ where }) {
        return recipes
          .filter((r) => where.menuItemId.in.includes(r.menuItemId))
          .map((r) => ({ ...r, ingredient: { name: r.name, unit: 'Kg' } }));
      },
    },
    ingredient: {
      async updateMany({ where, data }) {
        if (stock[where.id] >= where.currentStock.gte) {
          stock[where.id] -= data.currentStock.decrement;
          return { count: 1 };
        }
        return { count: 0 };
      },
      async update({ where, data }) {
        stock[where.id] += data.currentStock.increment;
      },
    },
    orderItem: {
      async findMany() {
        return orderItems;
      },
    },
    stockMovement: {
      async create({ data }) {
        movements.push(data);
      },
    },
  };
}

const recipes = [
  { menuItemId: 1, ingredientId: 10, quantity: 0.1, name: 'Chapati flour' },
  { menuItemId: 1, ingredientId: 11, quantity: 0.15, name: 'Beef' },
  { menuItemId: 2, ingredientId: 10, quantity: 0.1, name: 'Chapati flour' },
];

const close = (a, b) => Math.abs(a - b) < 1e-6;

test('computeNeeds adds up each ingredient across order lines', async () => {
  const db = fakeDb({ stock: {}, recipes });
  const needs = await computeNeeds(db, [
    { menuItemId: 1, quantity: 2 },
    { menuItemId: 2, quantity: 3 },
  ]);
  assert.equal(needs[10].amount, 0.5); // 0.1 x 2 + 0.1 x 3
  assert.equal(needs[11].amount, 0.3); // 0.15 x 2
});

test('items without a recipe use no ingredients', async () => {
  const db = fakeDb({ stock: {}, recipes });
  assert.deepEqual(await computeNeeds(db, [{ menuItemId: 99, quantity: 1 }]), {});
});

test('deductStock lowers the stock', async () => {
  const stock = { 10: 5, 11: 1 };
  const db = fakeDb({ stock, recipes });
  const needs = await computeNeeds(db, [{ menuItemId: 1, quantity: 2 }]);
  await deductStock(db, needs);
  assert.ok(close(stock[10], 4.8));
  assert.ok(close(stock[11], 0.7));
});

test('deductStock refuses when an ingredient is short and names it', async () => {
  const stock = { 10: 5, 11: 0.1 };
  const db = fakeDb({ stock, recipes });
  const needs = await computeNeeds(db, [{ menuItemId: 1, quantity: 1 }]);
  // (the real database transaction undoes any partial change; this fake does not)
  await assert.rejects(deductStock(db, needs), (err) => {
    assert.ok(err instanceof StockError);
    assert.match(err.message, /Beef/);
    return true;
  });
});

test('restoreStock puts the ingredients back', async () => {
  const stock = { 10: 4.8, 11: 0.7 };
  const db = fakeDb({ stock, recipes, orderItems: [{ menuItemId: 1, quantity: 2 }] });
  await restoreStock(db, 123);
  assert.ok(close(stock[10], 5));
  assert.ok(close(stock[11], 1));
});

test('deductStock records a SALE movement per ingredient when given order details', async () => {
  const stock = { 10: 5, 11: 1 };
  const movements = [];
  const db = fakeDb({ stock, recipes, movements });
  const needs = await computeNeeds(db, [{ menuItemId: 1, quantity: 2 }]);
  await deductStock(db, needs, { orderId: 7, userId: 3 });

  assert.equal(movements.length, 2);
  assert.ok(
    movements.every((m) => m.reason === 'SALE' && m.orderId === 7 && m.userId === 3 && m.change < 0)
  );
});

test('restoreStock only records history when asked to', async () => {
  const stock = { 10: 4.8, 11: 0.7 };
  const movements = [];
  const db = fakeDb({
    stock,
    recipes,
    movements,
    orderItems: [{ menuItemId: 1, quantity: 2 }],
  });

  await restoreStock(db, 123);
  assert.equal(movements.length, 0);

  await restoreStock(db, 123, true);
  assert.equal(movements.length, 2);
  assert.ok(
    movements.every((m) => m.reason === 'SALE_CANCELLED' && m.orderId === 123 && m.change > 0)
  );
});