const express = require('express');
const bcrypt = require('bcrypt'); // use 'bcryptjs' if that is what you installed
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

// Used to keep login timing the same when the email does not exist
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  // Always run a password check, so a wrong email takes as long as a wrong password
  const passwordOk = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  const match = Boolean(user) && passwordOk;
  if (!match) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (!user.active) {
    return res
      .status(403)
      .json({ error: 'This account has been deactivated. Contact your manager.' });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

router.post('/change-password', verifyToken, async (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Fill in both password fields' });
  }
  if (newPassword.length < 8 || newPassword.length > 72) {
    return res.status(400).json({ error: 'New password must be 8 to 72 characters' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'New password must be different' });
  }

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  const ok = await bcrypt.compare(currentPassword, user.password);
  if (!ok) {
    // 400, not 401, so the app does not log the user out for a typo
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  await prisma.user.update({
    where: { id: req.user.id },
    data: { password: await bcrypt.hash(newPassword, 10) },
  });
  res.json({ ok: true });
});

module.exports = router;