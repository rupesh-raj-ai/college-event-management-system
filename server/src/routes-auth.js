const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { signToken, authRequired, requireRole } = require('./auth');
const { isNonEmptyString, isValidEmail } = require('./validate');

const router = express.Router();

// Public registration: students only. Organizer and admin accounts are created
// by an admin (or the create-admin / create-organizer scripts).
router.post('/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!isNonEmptyString(name, 100)) return res.status(400).json({ error: 'name is required (max 100 chars).' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'A valid email is required.' });
  if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
    return res.status(400).json({ error: 'password must be 8-100 characters.' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), hash, 'student');
  const user = { id: info.lastInsertRowid, name: name.trim(), email: email.toLowerCase(), role: 'student' };
  res.status(201).json({ user, token: signToken(user) });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!isValidEmail(email) || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, token: signToken(user) });
});

router.get('/me', authRequired, (req, res) => {
  const user = db.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user });
});

// Admin creates organizer accounts.
router.post('/organizers', authRequired, requireRole('admin'), (req, res) => {
  const { name, email, password } = req.body || {};
  if (!isNonEmptyString(name, 100)) return res.status(400).json({ error: 'name is required (max 100 chars).' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'A valid email is required.' });
  if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
    return res.status(400).json({ error: 'password must be 8-100 characters.' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });
  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), hash, 'organizer');
  res.status(201).json({ user: { id: info.lastInsertRowid, name: name.trim(), email: email.toLowerCase(), role: 'organizer' } });
});

module.exports = router;
