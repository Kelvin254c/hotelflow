// Subtotal, tax and total for an order. Prices are whole Ksh; taxRate is a percentage.
function calculateTotals(lines, taxRate) {
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const tax = Math.round((subtotal * taxRate) / 100);
  return { subtotal, tax, total: subtotal + tax };
}

module.exports = { calculateTotals };