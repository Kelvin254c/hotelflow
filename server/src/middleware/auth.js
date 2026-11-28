const jwt = require('jsonwebtoken');
const prisma = require('../db');

async function verifyToken(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) return res.status(401).json({ error: 'Not logged in' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    // Look the user up every time, so deactivated accounts and role changes apply at once
    const user = await prisma.user.findUnique({ where: { id: payload.id } });
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Your account is no longer active' });
    }
    req.user = { id: user.id, role: user.role, name: user.name };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error. Check the server terminal.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You are not allowed to do this' });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };