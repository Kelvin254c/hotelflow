const prisma = require('./db');

const DEFAULTS = { businessName: 'Hotelflow', taxRate: 8 }; // taxRate is a percentage

async function getSettings() {
  const rows = await prisma.setting.findMany();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  const rate = map.taxRate === undefined ? NaN : Number(map.taxRate);
  return {
    businessName: map.businessName || DEFAULTS.businessName,
    taxRate: Number.isFinite(rate) ? rate : DEFAULTS.taxRate,
  };
}

module.exports = { getSettings };