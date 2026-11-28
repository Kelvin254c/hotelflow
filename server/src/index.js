require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const mpesa = require('./mpesa');
const { startSweeper } = require('./payments');
const { runSecurityChecks } = require('./securityCheck');

// Refuse to start with a weak signing key
if ((process.env.JWT_SECRET || '').length < 32) {
  console.error(
    '\nJWT_SECRET is missing or too short. Add a random value of at least 32 characters to server/.env.\n' +
      'Generate one with:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"\n'
  );
  process.exit(1);
}

const app = express();

// Only needed when the server sits behind one reverse proxy (deployment).
// Set TRUST_PROXY=1 so rate limits use the real visitor address.
const hops = Number(process.env.TRUST_PROXY);
if (Number.isInteger(hops) && hops > 0) app.set('trust proxy', hops);

const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(helmet());
app.use(cors({ origin: clientOrigins }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Safaricom calls this from the internet, so it is registered before the rate limits
app.use('/api/mpesa', require('./routes/mpesa'));

// Rate limits (kept in memory, so they reset when the server restarts)
const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 1000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true, // only failed attempts count
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts. Try again in 15 minutes.' },
});

app.use('/api', apiLimiter);
app.use(['/api/auth/login', '/api/auth/change-password'], loginLimiter);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/menu', require('./routes/menu'));
app.use('/api/menu-admin', require('./routes/menuAdmin'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/users', require('./routes/users'));
app.use('/api/settings', require('./routes/settings'));

// Unknown API routes and errors always answer with JSON
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request is too large' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request body' });
  }
  console.error(err);
  res.status(500).json({ error: 'Server error. Check the server terminal.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  const mode = mpesa.mode();
  console.log(`M-Pesa mode: ${mode}${mode === 'stk' ? ` (${mpesa.env()})` : ''}`);
  startSweeper();
  runSecurityChecks().catch((err) => console.error('Security check failed:', err.message));
});