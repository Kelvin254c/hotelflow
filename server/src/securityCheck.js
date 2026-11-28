const prisma = require('./db');

let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  bcrypt = require('bcryptjs');
}

const DEMO_ACCOUNTS = ['cashier@hotelflow.com', 'manager@hotelflow.com'];
const DEMO_PASSWORD = 'password123';

// Prints warnings about settings that are unsafe for real use
async function runSecurityChecks() {
  const warnings = [];

  if (/change-this|example|secret|password/i.test(process.env.JWT_SECRET || '')) {
    warnings.push('JWT_SECRET looks like a placeholder. Replace it with a random value.');
  }

  for (const email of DEMO_ACCOUNTS) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user && user.active && (await bcrypt.compare(DEMO_PASSWORD, user.password))) {
      warnings.push(
        `${email} still uses the demo password. Change it in Settings, or with Users > Reset password.`
      );
    }
  }

  if (warnings.length > 0) {
    console.warn('\nSECURITY WARNINGS');
    for (const w of warnings) console.warn(` - ${w}`);
    console.warn('');
  }
}

module.exports = { runSecurityChecks };