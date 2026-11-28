const express = require('express');
const prisma = require('../db');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireRole('MANAGER'));

const MAX_ID = 2147483647;
const PAGE_SIZE = 15;
const TOLERANCE = 0.0005;
const REASONS = ['OPENING', 'RESTOCK', 'WASTE', 'CORRECTION', 'SALE', 'SALE_CANCELLED'];

const parseId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= MAX_ID ? n : null;
};
const round3 = (n) => Math.round(n * 1000) / 1000;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function withStatus(item) {
  const currentStock = round3(item.currentStock);
  let status = 'IN_STOCK';
  if (currentStock <= 0) status = 'OUT';
  else if (currentStock <= item.minLevel) status = 'LOW';
  return { ...item, currentStock, status };
}

function parseBody(body) {
  const name = String(body.name || '').trim();
  const category = String(body.category || '').trim();
  const unit = String(body.unit || '').trim();
  const currentStock = Number(body.currentStock);
  const minLevel = Number(body.minLevel);
  const unitCost = Number(body.unitCost);

  if (!name || !category || !unit) {
    return { error: 'Name, category and unit are required' };
  }
  if ([currentStock, minLevel, unitCost].some((n) => !Number.isFinite(n) || n < 0)) {
    return { error: 'Stock, minimum level and cost must be numbers (0 or more)' };
  }
  return {
    data: { name, category, unit, currentStock, minLevel, unitCost: Math.round(unitCost) },
  };
}

// List all ingredients + summary numbers
router.get('/', async (req, res) => {
  const rows = await prisma.ingredient.findMany({ orderBy: { name: 'asc' } });
  const items = rows.map(withStatus);

  const stats = {
    total: items.length,
    inStock: items.filter((i) => i.status === 'IN_STOCK').length,
    low: items.filter((i) => i.status === 'LOW').length,
    out: items.filter((i) => i.status === 'OUT').length,
    stockValue: Math.round(items.reduce((s, i) => s + i.currentStock * i.unitCost, 0)),
  };

  res.json({ items, stats });
});

// Stock history (optionally for one ingredient or one reason)
router.get('/movements', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const where = {};

  const ingredientId = parseId(req.query.ingredientId);
  if (ingredientId) where.ingredientId = ingredientId;
  if (REASONS.includes(req.query.reason)) where.reason = req.query.reason;

  const [total, movements] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        ingredient: { select: { name: true, unit: true } },
        user: { select: { name: true } },
      },
    }),
  ]);

  res.json({ movements, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
});

// Add an ingredient
router.post('/', async (req, res) => {
  const { data, error } = parseBody(req.body);
  if (error) return res.status(400).json({ error });

  const created = await prisma.$transaction(async (tx) => {
    const item = await tx.ingredient.create({ data });
    if (item.currentStock > 0) {
      await tx.stockMovement.create({
        data: {
          ingredientId: item.id,
          change: item.currentStock,
          reason: 'OPENING',
          note: 'Added to inventory',
          userId: req.user.id,
        },
      });
    }
    return item;
  });
  res.status(201).json(withStatus(created));
});

// Record a restock (stock arrives) or wastage (stock lost)
router.post('/:id/adjust', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Ingredient not found' });

  const type = req.body.type;
  const amount = Math.round(Number(req.body.quantity) * 1000) / 1000;
  const note = String(req.body.note || '').trim().slice(0, 200);

  if (!['RESTOCK', 'WASTE'].includes(type)) {
    return res.status(400).json({ error: 'Choose restock or wastage' });
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
    return res.status(400).json({ error: 'Quantity must be greater than 0' });
  }
  if (type === 'WASTE' && !note) {
    return res
      .status(400)
      .json({ error: 'Say why the stock was lost (for example spoiled or dropped)' });
  }

  // Restocks can also update the price paid per unit
  let unitCost = null;
  if (type === 'RESTOCK' && req.body.unitCost !== undefined && req.body.unitCost !== '') {
    unitCost = Math.round(Number(req.body.unitCost));
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      return res.status(400).json({ error: 'Price must be a number (0 or more)' });
    }
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.ingredient.findUnique({ where: { id } });
      if (!item) throw httpError(404, 'Ingredient not found');

      if (type === 'WASTE') {
        const r = await tx.ingredient.updateMany({
          where: { id, currentStock: { gte: amount - TOLERANCE } },
          data: { currentStock: { decrement: amount } },
        });
        if (r.count === 0) {
          throw httpError(400, `Only ${round3(item.currentStock)} ${item.unit} in stock`);
        }
      } else {
        await tx.ingredient.update({
          where: { id },
          data: {
            currentStock: { increment: amount },
            ...(unitCost !== null ? { unitCost } : {}),
          },
        });
      }

      await tx.stockMovement.create({
        data: {
          ingredientId: id,
          change: type === 'WASTE' ? -amount : amount,
          reason: type,
          note: note || null,
          userId: req.user.id,
        },
      });
      return tx.ingredient.findUnique({ where: { id } });
    });
    res.json(withStatus(updated));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Edit an ingredient. A change to the stock number is recorded as a correction.
router.patch('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Ingredient not found' });

  const { data, error } = parseBody(req.body);
  if (error) return res.status(400).json({ error });

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.ingredient.findUnique({ where: { id } });
      if (!before) throw httpError(404, 'Ingredient not found');

      const item = await tx.ingredient.update({ where: { id }, data });
      const change = round3(item.currentStock - before.currentStock);
      if (change !== 0) {
        await tx.stockMovement.create({
          data: {
            ingredientId: id,
            change,
            reason: 'CORRECTION',
            note: 'Edited by hand',
            userId: req.user.id,
          },
        });
      }
      return item;
    });
    res.json(withStatus(updated));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Delete an ingredient (its recipe lines and stock history are removed too)
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Ingredient not found' });

  try {
    await prisma.ingredient.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Ingredient not found' });
    throw err;
  }
});

module.exports = router;