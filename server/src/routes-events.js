const express = require('express');
const db = require('./db');
const { authRequired, requireRole } = require('./auth');
const { validateEventInput, validateEventDates } = require('./validate');

const router = express.Router();

function getEvent(id) {
  if (!/^\d+$/.test(String(id))) return null;
  return db.prepare('SELECT * FROM events WHERE id = ?').get(Number(id));
}

function seatInfo(eventId) {
  const row = db.prepare(
    "SELECT COUNT(*) AS taken FROM registrations WHERE event_id = ? AND status = 'registered'"
  ).get(eventId);
  return row.taken;
}

function decorate(event) {
  const taken = seatInfo(event.id);
  const now = new Date();
  const past = new Date(event.event_date) <= now;
  const deadlinePassed = new Date(event.registration_deadline) <= now;
  let registration_status = 'open';
  if (event.status === 'cancelled') registration_status = 'cancelled';
  else if (past) registration_status = 'event_over';
  else if (deadlinePassed) registration_status = 'deadline_passed';
  else if (taken >= event.max_capacity) registration_status = 'full';
  return {
    ...event,
    registered_count: taken,
    available_seats: Math.max(0, event.max_capacity - taken),
    is_past: past,
    registration_status,
  };
}

// List events. ?when=upcoming|past|all (default all), ?q= search title/category,
// ?category= exact filter, ?date=YYYY-MM-DD day filter, ?status=active|cancelled.
router.get('/', (req, res) => {
  const { when = 'all', q, category, date, status } = req.query;
  const clauses = [];
  const params = [];
  if (when === 'upcoming') clauses.push("event_date > datetime('now')");
  else if (when === 'past') clauses.push("event_date <= datetime('now')");
  else if (when !== 'all') return res.status(400).json({ error: "when must be 'upcoming', 'past' or 'all'." });
  if (status) {
    if (!['active', 'cancelled'].includes(status)) return res.status(400).json({ error: "status must be 'active' or 'cancelled'." });
    clauses.push('status = ?'); params.push(status);
  }
  if (category) { clauses.push('LOWER(category) = LOWER(?)'); params.push(String(category)); }
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
    clauses.push("date(event_date) = ?"); params.push(String(date));
  }
  if (q) {
    clauses.push('(LOWER(title) LIKE ? OR LOWER(category) LIKE ?)');
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like);
  }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM events ${where} ORDER BY event_date ASC`).all(...params);
  res.json({ events: rows.map(decorate) });
});

router.get('/:id', (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: `Event ${req.params.id} not found.` });
  res.json({ event: decorate(event) });
});

// Create an event: organizers and admins only.
router.post('/', authRequired, requireRole('organizer', 'admin'), (req, res) => {
  const { errors, values } = validateEventInput(req.body || {});
  errors.push(...validateEventDates(values));
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const info = db.prepare(`
    INSERT INTO events (title, description, category, venue, event_date, registration_deadline, max_capacity, organizer_id)
    VALUES (@title, @description, @category, @venue, @event_date, @registration_deadline, @max_capacity, @organizer_id)
  `).run({ category: 'General', ...values, organizer_id: req.user.id });
  res.status(201).json({ event: decorate(db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid)) });
});

// Update an event: the organizer who owns it, or an admin.
router.put('/:id', authRequired, requireRole('organizer', 'admin'), (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: `Event ${req.params.id} not found.` });
  if (req.user.role !== 'admin' && event.organizer_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only manage events you created.' });
  }
  const { errors, values } = validateEventInput(req.body || {}, { partial: true });
  if (Object.keys(values).length === 0 && errors.length === 0) {
    return res.status(400).json({ error: 'No updatable fields provided.' });
  }
  const merged = { ...event, ...values };
  errors.push(...validateEventDates(merged));
  if (values.max_capacity !== undefined) {
    const taken = seatInfo(event.id);
    if (values.max_capacity < taken) {
      errors.push(`max_capacity cannot be below the ${taken} students already registered.`);
    }
  }
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const sets = Object.keys(values).map((k) => `${k} = @${k}`).join(', ');
  db.prepare(`UPDATE events SET ${sets} WHERE id = @id`).run({ ...values, id: event.id });
  res.json({ event: decorate(getEvent(event.id)) });
});

// Cancel an event: owner organizer or admin. Registrations are kept for records.
router.post('/:id/cancel', authRequired, requireRole('organizer', 'admin'), (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: `Event ${req.params.id} not found.` });
  if (req.user.role !== 'admin' && event.organizer_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only manage events you created.' });
  }
  if (event.status === 'cancelled') return res.status(409).json({ error: 'Event is already cancelled.' });
  db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(event.id);
  res.json({ event: decorate(getEvent(event.id)) });
});

module.exports = { router, getEvent, decorate };
