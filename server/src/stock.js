const round = (n) => Math.round(n * 10000) / 10000;
const TOLERANCE = 0.0005;

class StockError extends Error {}

// How much of each ingredient the given order lines use up
async function computeNeeds(client, lines) {
  const ids = lines.map((l) => l.menuItemId);
  const recipeRows = await client.recipe.findMany({
    where: { menuItemId: { in: ids } },
    include: { ingredient: true },
  });

  const needs = {};
  for (const line of lines) {
    for (const r of recipeRows.filter((r) => r.menuItemId === line.menuItemId)) {
      const need = needs[r.ingredientId] || {
        name: r.ingredient.name,
        unit: r.ingredient.unit,
        amount: 0,
      };
      need.amount = round(need.amount + r.quantity * line.quantity);
      needs[r.ingredientId] = need;
    }
  }
  return needs;
}

// Deduct stock inside a transaction. Throws StockError if anything is short,
// which cancels the whole transaction. When meta ({ orderId, userId }) is given,
// each change is also written to the stock history.
async function deductStock(tx, needs, meta) {
  const short = [];
  for (const [id, need] of Object.entries(needs)) {
    const result = await tx.ingredient.updateMany({
      where: { id: Number(id), currentStock: { gte: need.amount - TOLERANCE } },
      data: { currentStock: { decrement: need.amount } },
    });
    if (result.count === 0) {
      short.push(`${need.name} (need ${need.amount} ${need.unit})`);
    } else if (meta) {
      await tx.stockMovement.create({
        data: {
          ingredientId: Number(id),
          change: -need.amount,
          reason: 'SALE',
          orderId: meta.orderId,
          userId: meta.userId,
        },
      });
    }
  }
  if (short.length > 0) {
    throw new StockError(`Not enough stock for: ${short.join(', ')}`);
  }
}

// Put stock back (used when a payment fails or an order is cancelled)
async function restoreStock(tx, orderId, log = false) {
  const items = await tx.orderItem.findMany({ where: { orderId } });
  const needs = await computeNeeds(tx, items);
  for (const [id, need] of Object.entries(needs)) {
    await tx.ingredient.update({
      where: { id: Number(id) },
      data: { currentStock: { increment: need.amount } },
    });
    if (log) {
      await tx.stockMovement.create({
        data: {
          ingredientId: Number(id),
          change: need.amount,
          reason: 'SALE_CANCELLED',
          orderId,
        },
      });
    }
  }
}

module.exports = { computeNeeds, deductStock, restoreStock, StockError };