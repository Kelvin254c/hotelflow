const express = require('express');
const bcrypt = require('bcrypt'); // use 'bcryptjs' if that is what you installed
const prisma = require('../db');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireRole('MANAGER'));

const MAX_ID = 2147483647;
const ROLES = ['CASHIER', 'MANAGER'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  _count: { select: { orders: true } },
};

const cleanName = (v) => String(v || '').trim().slice(0, 60);
const cleanEmail = (v) => String(v || '').trim().toLowerCase();
const isId = (n) => Number.isInteger(n) && n > 0 && n <= MAX_ID;

function passwordError(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 72) {
    return 'Password must be 8 to 72 characters';
  }
  return null;
}

// List users
router.get('/', async (req, res) => {
  const users = await prisma.user.findMany({
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    select: publicFields,
  });
  res.json(users);
});

// Create a user
router.post('/', async (req, res) => {
  const name = cleanName(req.body.name);
  const email = cleanEmail(req.body.email);
  const role = req.body.role;
  const pwError = passwordError(req.body.password);

  if (!name) return res.status(400).json({ error: 'Name is required' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Choose a role' });
  if (pwError) return res.status(400).json({ error: pwError });

  try {
    const user = await prisma.user.create({
      data: { name, email, role, password: await bcrypt.hash(req.body.password, 10) },
      select: publicFields,
    });
    res.status(201).json(user);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }
    throw err;
  }
});

// Edit name, email, role, or active status
router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'User not found' });

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return res.status(404).json({ error: 'User not found' });

  const data = {};
  if (req.body.name !== undefined) {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Name is required' });
    data.name = name;
  }
  if (req.body.email !== undefined) {
    const email = cleanEmail(req.body.email);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
    data.email = email;
  }
  if (req.body.role !== undefined) {
    if (!ROLES.includes(req.body.role)) return res.status(400).json({ error: 'Invalid role' });
    data.role = req.body.role;
  }
  if (req.body.active !== undefined) data.active = Boolean(req.body.active);

  // A manager cannot lock themselves out
  if (id === req.user.id && ((data.role && data.role !== target.role) || data.active === false)) {
    return res
      .status(400)
      .json({ error: 'You cannot change your own role or deactivate your own account' });
  }

  try {
    const user = await prisma.user.update({ where: { id }, data, select: publicFields });
    res.json(user);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }
    if (err.code === 'P2025') return res.status(404).json({ error: 'User not found' });
    throw err;
  }
});

// Set a new password for someone else (for example when a cashier forgets theirs)
router.post('/:id/reset-password', async (req, res) => {
  const id = Number(req.params.id);
  if (!isId(id)) return res.status(404).json({ error: 'User not found' });
  if (id === req.user.id) {
    return res.status(400).json({ error: 'Use the Settings page to change your own password' });
  }

  const pwError = passwordError(req.body.password);
  if (pwError) return res.status(400).json({ error: pwError });

  try {
    await prisma.user.update({
      where: { id },
      data: { password: await bcrypt.hash(req.body.password, 10) },
    });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'User not found' });
    throw err;
  }
});

module.exports = router;