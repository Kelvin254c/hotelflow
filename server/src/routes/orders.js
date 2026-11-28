const express = require('express');
const prisma = require('../db');
const { verifyToken } = require('../middleware/auth');
const { getSettings } = require('../settings');
const { calculateTotals } = require('../money');
const { computeNeeds, deductStock, StockError } = require('../stock');
const mpesa = require('../mpesa');
const { markFailed, reconcile } = require('../payments');

const router = express.Router();

const PAGE_SIZE = 15;
const PAY_METHODS = ['MPESA', 'CASH', 'OTHER'];

const parseId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
};

// Managers see every order, cashiers only their own
const canSee = (user, order) => user.role === 'MANAGER' || order.cashierId === user.id;

// ---------- List orders (history) ----------
router.get('/', verifyToken, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const where = {};

  if (req.user.role !== 'MANAGER') where.cashierId = req.user.id;
  if (PAY_METHODS.includes(req.query.payMethod)) where.payMethod = req.query.payMethod;

  const search = String(req.query.search || '').trim().replace('#', '');
  if (search) where.id = /^\d{1,9}$/.test(search) ? Number(search) : -1;

  const createdAt = {};
  if (req.query.from) {
    const d = new Date(`${req.query.from}T00:00:00`);
    if (!isNaN(d)) createdAt.gte = d;
  }
  if (req.query.to) {
    const d = new Date(`${req.query.to}T23:59:59.999`);
    if (!isNaN(d)) createdAt.lte = d;
  }
  if (createdAt.gte || createdAt.lte) where.createdAt = createdAt;

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { cashier: { select: { name: true } }, items: true },
    }),
  ]);

  const orders = rows.map(({ items, ...o }) => ({
    ...o,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
  }));

  res.json({ orders, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
});

// ---------- Payment status (the cashier screen checks this while waiting) ----------
router.get('/:id/payment', verifyToken, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });

  let order = await prisma.order.findUnique({ where: { id } });
  if (!order || !canSee(req.user, order)) {
    return res.status(404).json({ error: 'Order not found' });
  }

  // Give the callback a head start, then ask Safaricom directly
  if (order.status === 'PENDING' && Date.now() - order.createdAt.getTime() > 12000) {
    await reconcile(order);
    order = await prisma.order.findUnique({ where: { id } });
  }

  res.json({
    status: order.status,
    note: order.paymentNote,
    mpesaReceipt: order.mpesaReceipt,
  });
});

// ---------- Cancel an unpaid order ----------
router.post('/:id/cancel', verifyToken, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });

  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || !canSee(req.user, order)) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const ok = await markFailed(id, 'Cancelled by cashier');
  if (!ok) {
    return res.status(409).json({ error: 'This order is no longer waiting for payment' });
  }
  res.json({ status: 'CANCELLED' });
});

// ---------- One order (for the receipt) ----------
router.get('/:id', verifyToken, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      cashier: { select: { name: true } },
      items: { include: { menuItem: { select: { name: true } } } },
    },
  });

  if (!order || !canSee(req.user, order)) {
    return res.status(404).json({ error: 'Order not found' });
  }
  res.json(order);
});

// ---------- Create an order ----------
router.post('/', verifyToken, async (req, res) => {
  const { items, payMethod, amountReceived, phone } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Order has no items' });
  }
  if (!PAY_METHODS.includes(payMethod)) {
    return res.status(400).json({ error: 'Invalid payment method' });
  }

  try {
    const ids = items.map((i) => i.menuItemId);
    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: ids }, active: true },
    });

    const lines = [];
    for (const i of items) {
      const menuItem = menuItems.find((m) => m.id === i.menuItemId);
      if (!menuItem || !Number.isInteger(i.quantity) || i.quantity < 1) {
        return res.status(400).json({ error: 'Invalid item in order' });
      }
      lines.push({
        menuItemId: menuItem.id,
        quantity: i.quantity,
        unitPrice: menuItem.price,
      });
    }

    const { taxRate } = await getSettings();
    const { subtotal, tax, total } = calculateTotals(lines, taxRate);

    // Cash orders must be paid in full
    let received = null;
    if (payMethod === 'CASH') {
      received = Math.round(Number(amountReceived));
      if (!Number.isFinite(received) || received < total) {
        return res.status(400).json({ error: 'Cash received is less than the total' });
      }
    }

    // Real M-Pesa: the customer's phone number is needed
    const useStk = payMethod === 'MPESA' && mpesa.mode() === 'stk';
    let mpesaPhone = null;
    if (useStk) {
      mpesaPhone = mpesa.normalizePhone(phone);
      if (!mpesaPhone) {
        return res
          .status(400)
          .json({ error: 'Enter a valid Safaricom number, for example 0712345678' });
      }
    }

    // Save the order and deduct stock together. If anything fails, nothing is saved.
    const needs = await computeNeeds(prisma, lines);
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          status: useStk ? 'PENDING' : 'COMPLETED',
          subtotal,
          tax,
          total,
          payMethod,
          amountReceived: received,
          mpesaPhone,
          cashierId: req.user.id,
          items: { create: lines },
        },
        include: { items: true },
      });
      // Deduct after the order exists, so each stock change can point to it
      await deductStock(tx, needs, { orderId: created.id, userId: req.user.id });
      return created;
    });

    if (!useStk) return res.status(201).json(order);

    // Send the payment prompt to the customer's phone
    try {
      const { checkoutRequestId } = await mpesa.stkPush({
        phone: mpesaPhone,
        amount: total,
        orderId: order.id,
      });
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { checkoutRequestId },
      });
      return res.status(201).json(updated);
    } catch (err) {
      console.error('STK push failed:', err.message);
      await markFailed(order.id, 'The M-Pesa request could not be sent');
      return res
        .status(502)
        .json({ error: `Could not send the M-Pesa request: ${err.message}` });
    }
  } catch (err) {
    if (err instanceof StockError) {
      return res.status(409).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Could not save the order' });
  }
});

module.exports = router;