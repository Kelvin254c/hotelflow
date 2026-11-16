require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mpesa = require('./mpesa');
const { startSweeper } = require('./payments');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/menu', require('./routes/menu'));
app.use('/api/menu-admin', require('./routes/menuAdmin'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/users', require('./routes/users'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/mpesa', require('./routes/mpesa'));

// Unknown API routes and errors always answer with JSON
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Check the server terminal.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  const mode = mpesa.mode();
  console.log(`M-Pesa mode: ${mode}${mode === 'stk' ? ` (${mpesa.env()})` : ''}`);
  startSweeper();
});