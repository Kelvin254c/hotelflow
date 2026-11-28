const prisma = require('./db');
const { restoreStock } = require('./stock');
const mpesa = require('./mpesa');

const MAX_WAIT_MS = 10 * 60 * 1000; // give up on a payment after 10 minutes

// Only a PENDING order can become COMPLETED, so a repeated callback changes nothing
async function markPaid(orderId, receipt) {
  const r = await prisma.order.updateMany({
    where: { id: orderId, status: 'PENDING' },
    data: { status: 'COMPLETED', mpesaReceipt: receipt || null, paymentNote: null },
  });
  return r.count === 1;
}

// Cancel a pending order and put its stock back
async function markFailed(orderId, note) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.order.updateMany({
      where: { id: orderId, status: 'PENDING' },
      data: { status: 'CANCELLED', paymentNote: note },
    });
    if (r.count === 1) await restoreStock(tx, orderId, true);
    return r.count === 1;
  });
}

// Money arrived for an order that was already cancelled: flag it for the manager
async function flagLatePayment(orderId, receipt) {
  await prisma.order.updateMany({
    where: { id: orderId, status: 'CANCELLED' },
    data: {
      mpesaReceipt: receipt || null,
      paymentNote:
        'PAYMENT RECEIVED AFTER CANCELLATION. Refund the customer or enter the order again.',
    },
  });
}

async function applyResult(orderId, { success, code, message, receipt }) {
  if (success) {
    const ok = await markPaid(orderId, receipt);
    if (!ok) await flagLatePayment(orderId, receipt);
    return;
  }
  await markFailed(orderId, mpesa.describeResult(code, message));
}

// Ask Safaricom about a pending order (at most once every 8 seconds per order)
const lastQuery = new Map();

async function reconcile(order, { force = false } = {}) {
  if (mpesa.mode() !== 'stk') return;
  if (order.status !== 'PENDING' || !order.checkoutRequestId) return;

  const now = Date.now();
  if (!force && now - (lastQuery.get(order.id) || 0) < 8000) return;
  lastQuery.set(order.id, now);

  try {
    const r = await mpesa.stkQuery(order.checkoutRequestId);
    if (r.done) {
      lastQuery.delete(order.id);
      await applyResult(order.id, r);
    }
  } catch (err) {
    console.error('M-Pesa status check failed:', err.message);
  }
}

// Every minute: check old pending orders, and expire the ones that never resolve
let sweeping = false;

async function sweepPending() {
  if (sweeping) return;
  sweeping = true;
  try {
    const pending = await prisma.order.findMany({
      where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - 60 * 1000) } },
    });

    for (const order of pending) {
      await reconcile(order, { force: true });

      const fresh = await prisma.order.findUnique({ where: { id: order.id } });
      if (!fresh || fresh.status !== 'PENDING') continue;

      const age = Date.now() - fresh.createdAt.getTime();
      if (age > MAX_WAIT_MS || (!fresh.checkoutRequestId && age > 2 * 60 * 1000)) {
        await markFailed(
          fresh.id,
          'No payment confirmation received. If the customer says they paid, check your M-Pesa statement.'
        );
      }
    }
  } catch (err) {
    console.error('Pending payment check failed:', err.message);
  } finally {
    sweeping = false;
  }
}

function startSweeper() {
  sweepPending();
  setInterval(sweepPending, 60 * 1000);
}

module.exports = { applyResult, markFailed, reconcile, startSweeper };