// validate.js (E4): small input checks for request bodies and URLs.
// Each returns the cleaned value or throws a 400 INVALID_VALUE ApiError that
// names the field, so the screen can show a clear message.

import { ApiError } from './errors.js';

// invalid: the 400 error for one field.
function invalid(field, why) {
  return new ApiError(400, 'INVALID_VALUE', `${field} ${why}`, { field });
}

// id: a positive whole number (from the URL or the body).
export function id(value, field) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isInteger(n) || n < 1) throw invalid(field, 'must be a positive whole number');
  return n;
}

// optionalId: like id(), but null / undefined are allowed (returns null).
export function optionalId(value, field) {
  return value === undefined || value === null || value === '' ? null : id(value, field);
}

// int: a whole number within [min, max].
export function int(value, field, { min = -Infinity, max = Infinity } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) throw invalid(field, `must be a whole number from ${min} to ${max}`);
  return value;
}

// number: any number within [min, max] (e.g. a fare).
export function number(value, field, { min = -Infinity } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || Number.isNaN(n) || n < min) throw invalid(field, `must be a number of at least ${min}`);
  return n;
}

// text: a non-empty string of at most `max` characters, trimmed.
export function text(value, field, { max = 200, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (!required) return null;
    throw invalid(field, 'is required');
  }
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw invalid(field, `must be text of 1 to ${max} characters`);
  return value.trim();
}

// oneOf: one of the allowed values (e.g. ARRIVED | DEPARTED).
export function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) throw invalid(field, `must be one of ${allowed.join(', ')}`);
  return value;
}

// time: an ISO date-time string, returned as a Date.
export function time(value, field) {
  const d = typeof value === 'string' ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) throw invalid(field, 'must be a date-time like 2026-11-20T08:41:00+05:30');
  return d;
}

// date: 'YYYY-MM-DD' (or undefined -> null for "today").
export function date(value, field) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw invalid(field, 'must be a date like 2026-11-20');
  }
  return value;
}

// email: a simple shape check (something@something.something).
export function email(value, field = 'email') {
  const v = text(value, field, { max: 150 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw invalid(field, 'must be an email address');
  return v.toLowerCase();
}
