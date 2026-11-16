const express = require('express');
const crypto = require('crypto');
const prisma = require('../db');
const { applyResult } = require('../payments');

const router = express.Router();

function secretMatches(given) {
  const expected = process.env.MPESA_CALLBACK_SECRET || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(expected);
  return expected.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Safaricom calls this with the result of each payment prompt.
// The secret in the address stops other people from sending fake results.
router.post('/callback/:secret', async (req, res) => {
  if (!secretMatches(req.params.secret)) {
    return res.status(404).json({ error: 'Not found' });
  }

  // Always answer Safaricom straight away
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  try {
    const cb = req.body && req.body.Body && req.body.Body.stkCallback;
    if (!cb || !cb.CheckoutRequestID) return;

    const order = await prisma.order.findUnique({
      where: { checkoutRequestId: cb.CheckoutRequestID },
    });
    if (!order) {
      console.warn('M-Pesa callback for an unknown payment request');
      return;
    }

    const code = Number(cb.ResultCode);
    if (code === 0) {
      const items = (cb.CallbackMetadata && cb.CallbackMetadata.Item) || [];
      const receipt = (items.find((i) => i.Name === 'MpesaReceiptNumber') || {}).Value;
      await applyResult(order.id, {
        success: true,
        receipt: receipt ? String(receipt) : null,
      });
    } else {
      await applyResult(order.id, { success: false, code, message: cb.ResultDesc });
    }
  } catch (err) {
    console.error('M-Pesa callback error:', err);
  }
});

module.exports = router;