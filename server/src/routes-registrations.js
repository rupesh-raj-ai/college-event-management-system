const express = require('express');
const db = require('./db');
const { authRequired, requireRole } = require('./auth');
const { getEvent, decorate } = require('./routes-events');

const router = express.Router();

// Student registers for an event.
router.post('/events/:id/register', authRequired, requireRole('student'), (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: `Event ${req.params.id} not found.` });
  if (event.status === 'cancelled') return res.status(409).json({ error: 'This event has been cancelled.' });
  const now = new Date();
  if (new Date(event.event_date) <= now) return res.status(409).json({ error: 'This event has already happened.' });
  if (new Date(event.registration_deadline) <= now) {
    return res.status(409).json({ error: 'Registration deadline has passed for this event.' });
  }
  const dup = db.prepare(
    "SELECT id FROM registrations WHERE event_id = ? AND student_id = ? AND status = 'registered'"
  ).get(event.id, req.user.id);
  if (dup) return res.status(409).json({ error: 'You are already registered for this event.' });
  const taken = db.prepare(
    "SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'registered'"
  ).get(event.id).n;
  if (taken >= event.max_capacity) return res.status(409).json({ error: 'This event is full.' });

  const info = db.prepare('INSERT INTO registrations (event_id, student_id) VALUES (?, ?)').run(event.id, req.user.id);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ registration: reg, event: decorate(event) });
});

// Student views only their own registrations.
router.get('/registrations/my', authRequired, requireRole('student'), (req, res) => {
  const rows = db.prepare(`
    SELECT r.id AS registration_id, r.status AS registration_status, r.registered_at, r.cancelled_at,
           e.id AS event_id, e.title, e.category, e.venue, e.event_date, e.registration_deadline, e.status AS event_status
    FROM registrations r JOIN events e ON e.id = r.event_id
    WHERE r.student_id = ?
    ORDER BY r.registered_at DESC
  `).all(req.user.id);
  res.json({
    registrations: rows.map((r) => ({
      id: r.registration_id,
      status: r.registration_status,
      registered_at: r.registered_at,
      cancelled_at: r.cancelled_at,
      event: {
        id: r.event_id, title: r.title, category: r.category, venue: r.venue,
        event_date: r.event_date, registration_deadline: r.registration_deadline,
        status: r.event_status,
      },
    })),
  });
});

// Organizer (owner) or admin views attendees for an event. ?q= searches name/email.
router.get('/events/:id/registrations', authRequired, requireRole('organizer', 'admin'), (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: `Event ${req.params.id} not found.` });
  if (req.user.role !== 'admin' && event.organizer_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only view registrations for events you created.' });
  }
  const clauses = ["r.event_id = ?", "r.status = 'registered'"];
  const params = [event.id];
  if (req.query.q) {
    clauses.push('(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ?)');
    const like = `%${String(req.query.q).toLowerCase()}%`;
    params.push(like, like);
  }
  const rows = db.prepare(`
    SELECT r.id, r.registered_at, u.id AS student_id, u.name, u.email
    FROM registrations r JOIN users u ON u.id = r.student_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY r.registered_at ASC
  `).all(...params);
  const d = decorate(event);
  res.json({
    event: { id: d.id, title: d.title, event_date: d.event_date, status: d.status },
    total_registrations: d.registered_count,
    available_seats: d.available_seats,
    registration_status: d.registration_status,
    attendees: rows,
  });
});

// Cancel a registration: the student who owns it (until the deadline), or an admin.
router.delete('/registrations/:id', authRequired, requireRole('student', 'admin'), (req, res) => {
  if (!/^\d+$/.test(String(req.params.id))) return res.status(404).json({ error: `Registration ${req.params.id} not found.` });
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(Number(req.params.id));
  if (!reg) return res.status(404).json({ error: `Registration ${req.params.id} not found.` });
  if (req.user.role !== 'admin' && reg.student_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only cancel your own registrations.' });
  }
  if (reg.status === 'cancelled') return res.status(409).json({ error: 'This registration is already cancelled.' });
  const event = getEvent(reg.event_id);
  if (req.user.role !== 'admin' && new Date(event.registration_deadline) <= new Date()) {
    return res.status(409).json({ error: 'The cancellation deadline has passed for this event.' });
  }
  db.prepare("UPDATE registrations SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ?").run(reg.id);
  res.json({ registration: db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id) });
});

module.exports = router;
