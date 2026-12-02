// HTTP test suite: starts the API on a temp DB and checks every requirement.
process.env.DATABASE_PATH = `/tmp/test-college-events-${Date.now()}.sqlite`;
process.env.JWT_SECRET = 'test-secret-key-for-college-events-0123456789';

const bcrypt = require('bcryptjs');
const app = require('./server');

let passed = 0, failed = 0;
const failures = [];
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; failures.push(name); console.log('FAIL:', name); }
}

async function api(base, method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  return { status: res.status, data };
}

const future = (days, hour = 10) => {
  const d = new Date(Date.now() + days * 86400000);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

async function main() {
  const db = require('./src/db');
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  // Seed an admin and two organizers directly (mirrors create-admin script).
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('Admin One', 'admin@college.edu', bcrypt.hashSync('admin-pass-123', 10), 'admin');
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('Org One', 'org1@college.edu', bcrypt.hashSync('org-pass-123', 10), 'organizer');
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('Org Two', 'org2@college.edu', bcrypt.hashSync('org-pass-123', 10), 'organizer');

  const admin = (await api(base, 'POST', '/api/auth/login', { body: { email: 'admin@college.edu', password: 'admin-pass-123' } })).data;
  const org1 = (await api(base, 'POST', '/api/auth/login', { body: { email: 'org1@college.edu', password: 'org-pass-123' } })).data;
  const org2 = (await api(base, 'POST', '/api/auth/login', { body: { email: 'org2@college.edu', password: 'org-pass-123' } })).data;

  // 1-5: student registration, login, bcrypt storage, JWT, roles.
  let r = await api(base, 'POST', '/api/auth/register', { body: { name: 'Asha Student', email: 'asha@student.edu', password: 'password123' } });
  check('student register 201', r.status === 201);
  check('register returns JWT', typeof r.data.token === 'string' && r.data.token.split('.').length === 3);
  check('register assigns student role', r.data.user.role === 'student');
  const asha = r.data;
  r = await api(base, 'POST', '/api/auth/register', { body: { name: 'Bikram S', email: 'bikram@student.edu', password: 'password123' } });
  const bikram = r.data;
  r = await api(base, 'POST', '/api/auth/register', { body: { name: 'Dup', email: 'asha@student.edu', password: 'password123' } });
  check('duplicate email rejected 409', r.status === 409);
  r = await api(base, 'POST', '/api/auth/register', { body: { name: 'Bad', email: 'not-an-email', password: 'password123' } });
  check('invalid email rejected 400', r.status === 400);
  r = await api(base, 'POST', '/api/auth/register', { body: { name: 'Short', email: 'short@student.edu', password: 'short' } });
  check('short password rejected 400', r.status === 400);
  const stored = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('asha@student.edu');
  check('password stored as bcrypt hash', stored.password_hash.startsWith('$2') && !stored.password_hash.includes('password123'));
  r = await api(base, 'POST', '/api/auth/login', { body: { email: 'asha@student.edu', password: 'wrong-password' } });
  check('wrong password rejected 401', r.status === 401);
  r = await api(base, 'POST', '/api/auth/login', { body: { email: 'asha@student.edu', password: 'password123' } });
  check('login ok', r.status === 200 && r.data.token);
  r = await api(base, 'GET', '/api/auth/me', { token: asha.token });
  check('auth me works', r.status === 200 && r.data.user.email === 'asha@student.edu');
  r = await api(base, 'GET', '/api/auth/me');
  check('me without token rejected 401', r.status === 401);

  // 6-11: event management.
  const validEvent = {
    title: 'Tech Fest 2026', description: 'Annual tech festival', category: 'Technology',
    venue: 'Main Auditorium', event_date: future(10, 10), registration_deadline: future(5, 23), max_capacity: 2,
  };
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: validEvent });
  check('organizer creates event 201', r.status === 201 && r.data.event.id);
  const techFest = r.data.event;
  r = await api(base, 'POST', '/api/events', { token: asha.token, body: validEvent });
  check('student cannot create event 403', r.status === 403);
  r = await api(base, 'POST', '/api/events', { body: validEvent });
  check('unauthenticated create rejected 401', r.status === 401);
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, title: '' } });
  check('missing title rejected 400', r.status === 400);
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, max_capacity: 0 } });
  check('zero capacity rejected 400', r.status === 400);
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, event_date: future(-1) } });
  check('past event_date rejected 400', r.status === 400);
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, registration_deadline: future(11) } });
  check('deadline after event rejected 400', r.status === 400);

  r = await api(base, 'POST', '/api/events', { token: org2.token, body: { ...validEvent, title: 'Cultural Night', category: 'Culture', venue: 'Open Stage', event_date: future(20), registration_deadline: future(15), max_capacity: 50 } });
  const cultural = r.data.event;
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, title: 'Old Seminar', category: 'Technology', event_date: future(2), registration_deadline: future(1), max_capacity: 10 } });
  const seminar = r.data.event;
  // Force one event into the past for past-events listing.
  db.prepare("UPDATE events SET event_date = datetime('now','-2 days'), registration_deadline = datetime('now','-3 days') WHERE id = ?").run(seminar.id);

  r = await api(base, 'GET', '/api/events');
  check('list events returns all', r.status === 200 && r.data.events.length === 3);
  r = await api(base, 'GET', '/api/events?when=upcoming');
  check('upcoming filter', r.data.events.length === 2 && r.data.events.every((e) => !e.is_past));
  r = await api(base, 'GET', '/api/events?when=past');
  check('past filter', r.data.events.length === 1 && r.data.events[0].title === 'Old Seminar');
  r = await api(base, 'GET', '/api/events?q=tech');
  check('search by title', r.data.events.some((e) => e.title === 'Tech Fest 2026'));
  r = await api(base, 'GET', '/api/events?q=culture');
  check('search by category', r.data.events.length === 1 && r.data.events[0].title === 'Cultural Night');
  const day = new Date(cultural.event_date).toISOString().slice(0, 10);
  r = await api(base, 'GET', `/api/events?date=${day}`);
  check('search by date', r.data.events.length === 1 && r.data.events[0].id === cultural.id);
  r = await api(base, 'GET', `/api/events/${techFest.id}`);
  check('event details', r.status === 200 && r.data.event.title === 'Tech Fest 2026');
  r = await api(base, 'GET', '/api/events/9999');
  check('missing event 404', r.status === 404);

  r = await api(base, 'PUT', `/api/events/${techFest.id}`, { token: org1.token, body: { venue: 'New Auditorium', max_capacity: 3 } });
  check('owner updates event', r.status === 200 && r.data.event.venue === 'New Auditorium' && r.data.event.max_capacity === 3);
  r = await api(base, 'PUT', `/api/events/${techFest.id}`, { token: org2.token, body: { venue: 'Hijack Hall' } });
  check('other organizer cannot update 403', r.status === 403);
  r = await api(base, 'PUT', `/api/events/${techFest.id}`, { token: admin.token, body: { description: 'Updated by admin' } });
  check('admin can update any event', r.status === 200);
  r = await api(base, 'PUT', `/api/events/${techFest.id}`, { token: org1.token, body: { event_date: future(-3) } });
  check('update to past date rejected', r.status === 400);

  // 12-17: registration rules (capacity is 3 after the update above).
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: asha.token });
  check('student registers 201', r.status === 201);
  const ashaReg = r.data.registration;
  check('register returns seats left', r.data.event.available_seats === 2);
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: asha.token });
  check('duplicate registration rejected 409', r.status === 409);
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: bikram.token });
  check('second student registers', r.status === 201);
  const bikramReg = r.data.registration;
  // third seat taken by another student
  const carla = (await api(base, 'POST', '/api/auth/register', { body: { name: 'Carla S', email: 'carla@student.edu', password: 'password123' } })).data;
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: carla.token });
  check('third student registers', r.status === 201);
  const deepa = (await api(base, 'POST', '/api/auth/register', { body: { name: 'Deepa S', email: 'deepa@student.edu', password: 'password123' } })).data;
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: deepa.token });
  check('full event rejects 409', r.status === 409 && /full/i.test(r.data.error));
  r = await api(base, 'POST', `/api/events/${seminar.id}/register`, { token: deepa.token });
  check('past event rejects registration', r.status === 409);
  // deadline passed but event in future
  r = await api(base, 'POST', '/api/events', { token: org1.token, body: { ...validEvent, title: 'Deadline Gone', event_date: future(6), registration_deadline: future(1), max_capacity: 5 } });
  const deadlineGone = r.data.event;
  db.prepare("UPDATE events SET registration_deadline = datetime('now','-1 hour') WHERE id = ?").run(deadlineGone.id);
  r = await api(base, 'POST', `/api/events/${deadlineGone.id}/register`, { token: deepa.token });
  check('deadline passed rejects 409', r.status === 409 && /deadline/i.test(r.data.error));
  r = await api(base, 'POST', '/api/events/9999/register', { token: deepa.token });
  check('register missing event 404', r.status === 404);
  r = await api(base, 'POST', `/api/events/${cultural.id}/register`, { token: org1.token });
  check('organizer cannot register as student 403', r.status === 403);

  // 18-22: organizer dashboard.
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations`, { token: org1.token });
  check('organizer sees attendees', r.status === 200 && r.data.attendees.length === 3);
  check('dashboard totals', r.data.total_registrations === 3 && r.data.available_seats === 0 && r.data.registration_status === 'full');
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations?q=asha`, { token: org1.token });
  check('search attendees by name', r.data.attendees.length === 1 && r.data.attendees[0].name === 'Asha Student');
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations?q=bikram@student`, { token: org1.token });
  check('search attendees by email', r.data.attendees.length === 1);
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations`, { token: org2.token });
  check('other organizer cannot view attendees 403', r.status === 403);
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations`, { token: admin.token });
  check('admin can view attendees', r.status === 200);
  r = await api(base, 'GET', `/api/events/${techFest.id}/registrations`, { token: asha.token });
  check('student cannot view attendees 403', r.status === 403);

  // 23-27: security + cancellation.
  r = await api(base, 'GET', '/api/registrations/my', { token: asha.token });
  check('student sees own registrations', r.status === 200 && r.data.registrations.length === 1 && r.data.registrations[0].event.title === 'Tech Fest 2026');
  r = await api(base, 'GET', '/api/registrations/my', { token: bikram.token });
  check('each student sees only theirs', r.data.registrations.every((x) => x.event.title === 'Tech Fest 2026') && r.data.registrations.length === 1);
  r = await api(base, 'DELETE', `/api/registrations/${bikramReg.id}`, { token: asha.token });
  check("cannot cancel someone else's registration 403", r.status === 403);
  r = await api(base, 'DELETE', `/api/registrations/${bikramReg.id}`, { token: bikram.token });
  check('student cancels own registration', r.status === 200 && r.data.registration.status === 'cancelled');
  r = await api(base, 'GET', `/api/events/${techFest.id}`, {});
  check('seat freed after cancel', r.data.event.available_seats === 1);
  r = await api(base, 'POST', `/api/events/${techFest.id}/register`, { token: bikram.token });
  check('re-register after cancel works', r.status === 201);
  r = await api(base, 'DELETE', `/api/registrations/${ashaReg.id}`, { token: admin.token });
  check('admin can cancel any registration', r.status === 200);
  r = await api(base, 'DELETE', `/api/registrations/${ashaReg.id}`, { token: admin.token });
  check('double cancel rejected 409', r.status === 409);
  r = await api(base, 'DELETE', '/api/registrations/9999', { token: admin.token });
  check('missing registration 404', r.status === 404);
  // cancel not permitted after deadline (student)
  r = await api(base, 'POST', `/api/events/${deadlineGone.id}/register`, { token: admin.token });
  check('non-student cannot register', r.status === 403);
  db.prepare("INSERT INTO registrations (event_id, student_id) VALUES (?, ?)").run(deadlineGone.id, deepa.user.id);
  const deepaRegId = db.prepare("SELECT id FROM registrations WHERE event_id = ? AND student_id = ?").get(deadlineGone.id, deepa.user.id).id;
  r = await api(base, 'DELETE', `/api/registrations/${deepaRegId}`, { token: deepa.token });
  check('student cancel after deadline rejected', r.status === 409);

  // event cancel
  r = await api(base, 'POST', `/api/events/${cultural.id}/cancel`, { token: org1.token });
  check('other organizer cannot cancel event 403', r.status === 403);
  r = await api(base, 'POST', `/api/events/${cultural.id}/cancel`, { token: org2.token });
  check('owner cancels event', r.status === 200 && r.data.event.status === 'cancelled');
  r = await api(base, 'POST', `/api/events/${cultural.id}/register`, { token: deepa.token });
  check('cancelled event rejects registration', r.status === 409);
  r = await api(base, 'POST', `/api/events/${cultural.id}/cancel`, { token: org2.token });
  check('double event cancel 409', r.status === 409);

  // capacity cannot drop below current registrations
  r = await api(base, 'PUT', `/api/events/${techFest.id}`, { token: org1.token, body: { max_capacity: 1 } });
  check('capacity below registrations rejected', r.status === 400);

  // bad JSON
  const raw = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  check('malformed JSON 400', raw.status === 400);

  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) { console.log('Failed:', failures.join(' | ')); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
