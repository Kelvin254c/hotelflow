const express = require('express');
const prisma = require('../db');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireRole('MANAGER'));

const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;
const METHODS = ['CASH', 'MPESA', 'OTHER'];

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pctChange = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 100) : null);
const methodOf = (m) => (m === 'CASH' || m === 'MPESA' ? m : 'OTHER');
const emptyDay = () => ({ orders: 0, CASH: 0, MPESA: 0, OTHER: 0 });

function parseDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const d = new Date(`${value}T00:00:00`);
  return isNaN(d) ? null : d;
}

// Either ?from=YYYY-MM-DD&to=YYYY-MM-DD, or ?days=1|7|30|90
function resolveRange(query) {
  const from = parseDay(query.from);
  const to = parseDay(query.to);

  if (from && to) {
    if (to < from) return { error: 'The end date must not be before the start date' };
    const days = Math.round((to - from) / DAY) + 1;
    if (days > MAX_DAYS) return { error: 'Choose a range of one year or less' };
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    return { start: from, end, days };
  }

  const requested = Number(query.days);
  const days = [1, 7, 30, 90].includes(requested) ? requested : 30;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end, days };
}

router.get('/', async (req, res) => {
  const range = resolveRange(req.query);
  if (range.error) return res.status(400).json({ error: range.error });
  const { start, end, days } = range;

  // The period of the same length just before this one, for comparison
  const prevStart = new Date(start);
  prevStart.setDate(prevStart.getDate() - days);

  const [orders, prev, menuItems, ingredients, recent, cancelled, refundsNeeded] =
    await Promise.all([
      prisma.order.findMany({
        where: { status: 'COMPLETED', createdAt: { gte: start, lte: end } },
        include: { items: true, cashier: { select: { name: true } } },
      }),
      prisma.order.aggregate({
        where: { status: 'COMPLETED', createdAt: { gte: prevStart, lt: start } },
        _sum: { total: true },
        _count: true,
      }),
      prisma.menuItem.findMany({
        include: {
          category: true,
          recipes: { include: { ingredient: { select: { unitCost: true } } } },
        },
      }),
      prisma.ingredient.findMany(),
      prisma.order.findMany({
        where: { status: 'COMPLETED' },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.order.count({
        where: { status: 'CANCELLED', createdAt: { gte: start, lte: end } },
      }),
      prisma.order.count({
        where: {
          status: 'CANCELLED',
          createdAt: { gte: start, lte: end },
          paymentNote: { startsWith: 'PAYMENT RECEIVED' },
        },
      }),
    ]);

  // Name, category and cost of one serving of each menu item (from its recipe)
  const info = {};
  for (const m of menuItems) {
    info[m.id] = {
      name: m.name,
      category: m.category.name,
      cost: m.recipes.reduce((s, r) => s + r.quantity * r.ingredient.unitCost, 0),
    };
  }

  const totals = { revenue: 0, netSales: 0, tax: 0, itemsSold: 0, cogs: 0 };
  const byMethod = { CASH: { count: 0, amount: 0 }, MPESA: { count: 0, amount: 0 }, OTHER: { count: 0, amount: 0 } };
  const dailyMap = {};
  const cashierMap = {};
  const catMap = {};
  const itemMap = {};

  for (const o of orders) {
    const m = methodOf(o.payMethod);

    totals.revenue += o.total;
    totals.netSales += o.subtotal;
    totals.tax += o.tax;
    byMethod[m].count += 1;
    byMethod[m].amount += o.total;

    const day = dailyMap[dayKey(o.createdAt)] || (dailyMap[dayKey(o.createdAt)] = emptyDay());
    day.orders += 1;
    day[m] += o.total;

    const cashier = cashierMap[o.cashierId] || (cashierMap[o.cashierId] = { name: o.cashier.name, total: 0, ...emptyDay() });
    cashier.orders += 1;
    cashier[m] += o.total;
    cashier.total += o.total;

    for (const i of o.items) {
      totals.itemsSold += i.quantity;
      const it = info[i.menuItemId];
      if (!it) continue;

      const amount = i.unitPrice * i.quantity;
      totals.cogs += it.cost * i.quantity;
      catMap[it.category] = (catMap[it.category] || 0) + amount;

      const row = itemMap[it.name] || (itemMap[it.name] = { name: it.name, quantity: 0, revenue: 0 });
      row.quantity += i.quantity;
      row.revenue += amount;
    }
  }

  // Sales per day (days with no sales show 0)
  const daily = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const row = dailyMap[dayKey(d)] || emptyDay();
    daily.push({
      date: dayKey(d),
      label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      orders: row.orders,
      cash: row.CASH,
      mpesa: row.MPESA,
      other: row.OTHER,
      total: row.CASH + row.MPESA + row.OTHER,
    });
  }

  const payments = METHODS.map((method) => ({
    method,
    count: byMethod[method].count,
    amount: byMethod[method].amount,
  }));

  const byCashier = Object.values(cashierMap)
    .map((c) => ({
      name: c.name,
      orders: c.orders,
      cash: c.CASH,
      mpesa: c.MPESA,
      other: c.OTHER,
      total: c.total,
    }))
    .sort((a, b) => b.total - a.total);

  const byCategory = Object.entries(catMap)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const topItems = Object.values(itemMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // Profit estimate: sales without tax, minus the cost of the ingredients used
  const cogs = Math.round(totals.cogs);
  const profit = totals.netSales - cogs;
  const margin =
    totals.netSales > 0 ? Math.round((profit / totals.netSales) * 1000) / 10 : null;

  // Inventory overview
  const inventory = { inStock: 0, low: 0, out: 0 };
  const lowNames = [];
  for (const g of ingredients) {
    if (g.currentStock <= 0) {
      inventory.out++;
      lowNames.push(g.name);
    } else if (g.currentStock <= g.minLevel) {
      inventory.low++;
      lowNames.push(g.name);
    } else {
      inventory.inStock++;
    }
  }

  // Insights
  const revenueChange = pctChange(totals.revenue, prev._sum.total || 0);
  const previousLabel = days === 1 ? 'day' : `${days} days`;
  const insights = [];
  if (topItems[0]) insights.push(`${topItems[0].name} is your top seller.`);
  if (revenueChange !== null) {
    insights.push(
      `Sales ${revenueChange >= 0 ? 'increased' : 'decreased'} by ${Math.abs(revenueChange)}% compared to the previous ${previousLabel}.`
    );
  }
  if (totals.revenue > 0) {
    const cashShare = Math.round((byMethod.CASH.amount / totals.revenue) * 100);
    const mpesaShare = Math.round((byMethod.MPESA.amount / totals.revenue) * 100);
    insights.push(`Cash made up ${cashShare}% of sales and M-Pesa ${mpesaShare}%.`);
  }
  for (const name of lowNames.slice(0, 3)) {
    insights.push(`Stock for ${name} is running low. Consider restocking.`);
  }
  if (insights.length === 0) insights.push('No insights yet. Complete some orders first.');

  res.json({
    range: { from: dayKey(start), to: dayKey(end), days },
    revenue: totals.revenue,
    revenueChange,
    tax: totals.tax,
    netSales: totals.netSales,
    orderCount: orders.length,
    orderChange: pctChange(orders.length, prev._count),
    avgOrder: orders.length ? Math.round(totals.revenue / orders.length) : 0,
    itemsSold: totals.itemsSold,
    profit,
    margin,
    payments,
    daily,
    byCashier,
    byCategory,
    topItems,
    inventory,
    recent,
    insights,
    cancelled,
    refundsNeeded,
  });
});

module.exports = router;