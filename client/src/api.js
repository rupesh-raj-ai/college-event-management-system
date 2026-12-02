// Two honest modes:
//  - Live mode: VITE_API_BASE points at the running Node API (or the dev proxy at /api).
//    Everything talks to the real backend: auth, events, registrations, dashboard.
//  - Demo mode (no backend configured, e.g. the GitHub Pages preview): sample data
//    stored in the browser only. The UI labels this clearly.
// Demo mode is chosen at build time with VITE_DEMO=true (used for the GitHub
// Pages preview). Any other build is the real app: it talks to the API at
// VITE_API_BASE, or same-origin /api when served by the Express server or the
// Vite dev proxy.
export const isDemo = import.meta.env.VITE_DEMO === 'true';
export const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const DAY = 86400000;
const at = (days, h = 10) => { const d = new Date(Date.now() + days * DAY); d.setHours(h, 0, 0, 0); return d.toISOString(); };

const SAMPLE_EVENTS = [
  { id: 1, title: 'Tech Fest 2026', category: 'Technology', venue: 'Main Auditorium', event_date: at(12), registration_deadline: at(7, 23), max_capacity: 200, description: 'Two days of coding contests, robotics and project expo.', registered_count: 143 },
  { id: 2, title: 'Cultural Night', category: 'Culture', venue: 'Open Air Stage', event_date: at(18, 18), registration_deadline: at(14, 23), max_capacity: 500, description: 'Music, dance and drama by student clubs.', registered_count: 500 },
  { id: 3, title: 'Inter-College Cricket', category: 'Sports', venue: 'College Ground', event_date: at(9, 9), registration_deadline: at(4, 23), max_capacity: 30, description: 'T20 tournament, 8 colleges participating.', registered_count: 21 },
  { id: 4, title: 'AI Workshop', category: 'Technology', venue: 'Lab Block B', event_date: at(6, 11), registration_deadline: at(-1, 23), max_capacity: 60, description: 'Hands-on session on machine learning basics.', registered_count: 44 },
  { id: 5, title: 'Alumni Meet 2025', category: 'Networking', venue: 'Seminar Hall', event_date: at(-20, 17), registration_deadline: at(-25, 23), max_capacity: 150, description: 'Annual alumni gathering and talks.', registered_count: 132 },
];

function decorate(e, extra = 0) {
  const taken = e.registered_count + extra;
  const now = new Date();
  const past = new Date(e.event_date) <= now;
  const deadlinePassed = new Date(e.registration_deadline) <= now;
  let registration_status = 'open';
  if (past) registration_status = 'event_over';
  else if (deadlinePassed) registration_status = 'deadline_passed';
  else if (taken >= e.max_capacity) registration_status = 'full';
  return { ...e, registered_count: taken, available_seats: Math.max(0, e.max_capacity - taken), is_past: past, registration_status };
}

function demoRegs() { try { return JSON.parse(localStorage.getItem('demo-registrations') || '[]'); } catch { return []; } }
function saveDemoRegs(r) { localStorage.setItem('demo-registrations', JSON.stringify(r)); }

export function demoRegisteredIds() { return demoRegs().map((r) => r.event_id); }

export async function registerDemo(eventId) {
  const regs = demoRegs();
  if (regs.some((r) => r.event_id === eventId)) throw new Error('You are already registered for this event (demo).');
  regs.push({ event_id: eventId, at: new Date().toISOString() });
  saveDemoRegs(regs);
}

export async function cancelDemo(eventId) {
  saveDemoRegs(demoRegs().filter((r) => r.event_id !== eventId));
}

// ---- Live API client ----
async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  register: (name, email, password) => call('POST', '/auth/register', { body: { name, email, password } }),
  login: (email, password) => call('POST', '/auth/login', { body: { email, password } }),
  createOrganizer: (token, name, email, password) => call('POST', '/auth/organizers', { token, body: { name, email, password } }),
  listEvents: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    return call('GET', `/events?${q}`);
  },
  getEvent: (id) => call('GET', `/events/${id}`),
  createEvent: (token, event) => call('POST', '/events', { token, body: event }),
  updateEvent: (token, id, changes) => call('PUT', `/events/${id}`, { token, body: changes }),
  cancelEvent: (token, id) => call('POST', `/events/${id}/cancel`, { token }),
  registerForEvent: (token, id) => call('POST', `/events/${id}/register`, { token }),
  myRegistrations: (token) => call('GET', '/registrations/my', { token }),
  eventRegistrations: (token, id, q) => call('GET', `/events/${id}/registrations${q ? `?q=${encodeURIComponent(q)}` : ''}`, { token }),
  cancelRegistration: (token, id) => call('DELETE', `/registrations/${id}`, { token }),
};

export async function listDemoEvents({ when = 'all', q = '' } = {}) {
  await new Promise((r) => setTimeout(r, 150));
  const regs = demoRegs();
  let events = SAMPLE_EVENTS.map((e) => decorate(e, regs.filter((r) => r.event_id === e.id).length));
  if (when === 'upcoming') events = events.filter((e) => !e.is_past);
  if (when === 'past') events = events.filter((e) => e.is_past);
  if (q) events = events.filter((e) => (e.title + ' ' + e.category).toLowerCase().includes(q.toLowerCase()));
  return events;
}
