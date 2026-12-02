// Usage: node create-organizer.js "Organizer Name" organizer@college.edu "strong-password"
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./src/db');

const [name, email, password] = process.argv.slice(2);
if (!name || !email || !password) {
  console.error('Usage: node create-organizer.js "Name" email@example.com "password"');
  process.exit(1);
}
const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
if (existing) {
  console.error('A user with this email already exists.');
  process.exit(1);
}
const hash = bcrypt.hashSync(password, 10);
const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
  .run(name, email.toLowerCase(), hash, 'organizer');
console.log(`Organizer created with id ${info.lastInsertRowid}`);
