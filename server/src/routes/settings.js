const express = require('express');
const prisma = require('../db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { getSettings } = require('../settings');
const mpesa = require('../mpesa');

const router = express.Router();

// Everyone who is logged in can read the settings (the cashier needs the tax rate)
router.get('/', verifyToken, async (req, res) => {
  res.json({ ...(await getSettings()), mpesaMode: mpesa.mode() });
});

// Only managers can change them
router.put('/', verifyToken, requireRole('MANAGER'), async (req, res) => {
  const businessName = String(req.body.businessName || '').trim().slice(0, 60);
  const taxRate = Number(req.body.taxRate);

  if (!businessName) {
    return res.status(400).json({ error: 'Business name is required' });
  }
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    return res.status(400).json({ error: 'Tax rate must be a number from 0 to 100' });
  }
  const rate = Math.round(taxRate * 100) / 100;

  await prisma.$transaction([
    prisma.setting.upsert({
      where: { key: 'businessName' },
      update: { value: businessName },
      create: { key: 'businessName', value: businessName },
    }),
    prisma.setting.upsert({
      where: { key: 'taxRate' },
      update: { value: String(rate) },
      create: { key: 'taxRate', value: String(rate) },
    }),
  ]);

  res.json(await getSettings());
});

module.exports = router;