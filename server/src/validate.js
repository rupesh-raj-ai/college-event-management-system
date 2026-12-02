function isNonEmptyString(v, max = 500) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= max;
}

function isValidEmail(v) {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 200;
}

// Accepts ISO-ish date/datetime strings; returns a Date or null.
function parseDate(v) {
  if (typeof v !== 'string' || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function validateEventInput(body, { partial = false } = {}) {
  const errors = [];
  const out = {};
  const need = (k) => !partial || body[k] !== undefined;

  if (need('title')) {
    if (!isNonEmptyString(body.title, 200)) errors.push('title is required (max 200 chars).');
    else out.title = body.title.trim();
  }
  if (need('description')) {
    if (body.description !== undefined && typeof body.description !== 'string') errors.push('description must be a string.');
    else out.description = (body.description || '').trim();
  }
  if (need('category')) {
    if (body.category !== undefined && !isNonEmptyString(body.category, 100)) errors.push('category must be a non-empty string.');
    else if (body.category !== undefined) out.category = body.category.trim();
  }
  if (need('venue')) {
    if (!isNonEmptyString(body.venue, 200)) errors.push('venue is required (max 200 chars).');
    else out.venue = body.venue.trim();
  }
  if (need('event_date')) {
    const d = parseDate(body.event_date);
    if (!d) errors.push('event_date must be a valid date/time (e.g. 2026-12-20T10:00:00).');
    else out.event_date = d.toISOString();
  }
  if (need('registration_deadline')) {
    const d = parseDate(body.registration_deadline);
    if (!d) errors.push('registration_deadline must be a valid date/time.');
    else out.registration_deadline = d.toISOString();
  }
  if (need('max_capacity')) {
    const n = Number(body.max_capacity);
    if (!Number.isInteger(n) || n <= 0 || n > 1000000) errors.push('max_capacity must be a positive integer.');
    else out.max_capacity = n;
  }
  return { errors, values: out };
}

// Cross-field date rules, run with the would-be final values.
function validateEventDates(values) {
  const errors = [];
  const now = new Date();
  if (values.event_date && values.registration_deadline) {
    if (new Date(values.registration_deadline) >= new Date(values.event_date)) {
      errors.push('registration_deadline must be before event_date.');
    }
  }
  if (values.event_date && new Date(values.event_date) <= now) {
    errors.push('event_date must be in the future.');
  }
  return errors;
}

module.exports = { isNonEmptyString, isValidEmail, parseDate, validateEventInput, validateEventDates };
