const express = require('express');
const prisma = require('../db');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireRole('MANAGER'));

const MAX_ID = 2147483647;
const isId = (n) => Number.isInteger(n) && n > 0 && n <= MAX_ID;
const cleanName = (v) => String(v || '').trim().slice(0, 80);

function parseItem(body) {
  const name = cleanName(body.name);
  const price = Number(body.price);
  const categoryId = Number(body.categoryId);
  const imageUrl = String(body.imageUrl || '').trim();
  const active = body.active === undefined ? true : Boolean(body.active);

  if (!name) return { error: 'Name is required' };
  if (!Number.isInteger(price) || price < 1 || price > 1000000) {
    return { error: 'Price must be a whole number of Ksh (at least 1)' };
  }
  if (!isId(categoryId)) return { error: 'Choose a category' };
  if (imageUrl && !/^https?:\/\/\S+$/i.test(imageUrl)) {
    return { error: 'Image link must start with http:// or https://' };
  }
  return { data: { name, price, categoryId, imageUrl: imageUrl || null, active } };
}

// Everything the Menu page needs in one request
router.get('/', async (req, res) => {
  const [categories, items, ingredients] = await Promise.all([
    prisma.category.findMany({
      orderBy: { id: 'asc' },
      include: { _count: { select: { items: true } } },
    }),
    prisma.menuItem.findMany({
      orderBy: [{ categoryId: 'asc' }, { name: 'asc' }],
      include: {
        category: { select: { name: true } },
        recipes: { include: { ingredient: { select: { name: true, unit: true } } } },
      },
    }),
    prisma.ingredient.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, unit: true },
    }),
  ]);
  res.json({ categories, items, ingredients });
});

// ---------- Menu items ----------
router.post('/items', async (req, res) => {
  const { data, error } = parseItem(req.body);
  if (error) return res.status(400).json({ error });

  const category = await prisma.category.findUnique({ where: { id: data.categoryId } });
  if (!category) return res.status(400).json({ error: 'Category not found' });

  const item = await prisma.menuItem.create({ data });
  res.status(201).json(item);
});

router.patch('/items/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'Item not found' });

  const { data, error } = parseItem(req.body);
  if (error) return res.status(400).json({ error });

  const category = await prisma.category.findUnique({ where: { id: data.categoryId } });
  if (!category) return res.status(400).json({ error: 'Category not found' });

  try {
    const item = await prisma.menuItem.update({ where: { id }, data });
    res.json(item);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Item not found' });
    throw err;
  }
});

router.delete('/items/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'Item not found' });

  const used = await prisma.orderItem.count({ where: { menuItemId: id } });
  if (used > 0) {
    return res.status(409).json({
      error: 'This item appears in past orders, so it cannot be deleted. Hide it instead.',
    });
  }

  try {
    await prisma.menuItem.delete({ where: { id } }); // its recipe lines are removed too
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Item not found' });
    throw err;
  }
});

// Replace the whole recipe of one item
router.put('/items/:id/recipe', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'Item not found' });
  if (!Array.isArray(req.body.parts)) {
    return res.status(400).json({ error: 'Recipe is missing' });
  }

  const seen = new Set();
  const rows = [];
  for (const p of req.body.parts) {
    const ingredientId = Number(p.ingredientId);
    const quantity = Math.round(Number(p.quantity) * 10000) / 10000;
    if (!isId(ingredientId)) {
      return res.status(400).json({ error: 'Choose an ingredient for every row' });
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) {
      return res.status(400).json({ error: 'Each amount must be greater than 0' });
    }
    if (seen.has(ingredientId)) {
      return res.status(400).json({ error: 'Each ingredient can only appear once' });
    }
    seen.add(ingredientId);
    rows.push({ menuItemId: id, ingredientId, quantity });
  }

  const item = await prisma.menuItem.findUnique({ where: { id } });
  if (!item) return res.status(404).json({ error: 'Item not found' });

  const found = await prisma.ingredient.count({
    where: { id: { in: rows.map((r) => r.ingredientId) } },
  });
  if (found !== rows.length) {
    return res.status(400).json({ error: 'An ingredient was not found' });
  }

  await prisma.$transaction([
    prisma.recipe.deleteMany({ where: { menuItemId: id } }),
    prisma.recipe.createMany({ data: rows }),
  ]);
  res.json({ ok: true });
});

// ---------- Categories ----------
router.post('/categories', async (req, res) => {
  const name = cleanName(req.body.name);
  if (!name) return res.status(400).json({ error: 'Category name is required' });

  const exists = await prisma.category.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
  });
  if (exists) return res.status(409).json({ error: 'That category already exists' });

  const category = await prisma.category.create({ data: { name } });
  res.status(201).json(category);
});

router.patch('/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'Category not found' });

  const name = cleanName(req.body.name);
  if (!name) return res.status(400).json({ error: 'Category name is required' });

  const exists = await prisma.category.findFirst({
    where: { id: { not: id }, name: { equals: name, mode: 'insensitive' } },
  });
  if (exists) return res.status(409).json({ error: 'That category already exists' });

  try {
    const category = await prisma.category.update({ where: { id }, data: { name } });
    res.json(category);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Category not found' });
    throw err;
  }
});

router.delete('/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'Category not found' });

  const count = await prisma.menuItem.count({ where: { categoryId: id } });
  if (count > 0) {
    return res
      .status(409)
      .json({ error: 'This category still has items. Move or delete them first.' });
  }

  try {
    await prisma.category.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Category not found' });
    throw err;
  }
});

module.exports = router;