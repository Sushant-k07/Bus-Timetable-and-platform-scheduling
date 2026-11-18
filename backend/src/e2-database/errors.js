// errors.js (E2): turns PostgreSQL errors into short reason codes.
// Why: the database is the final judge of what is valid (constraints and
// triggers). Callers should get a clear code like SEAT_TAKEN, not a raw
// PostgreSQL message, so E4 can choose the right HTTP status.

// Error raised by E2's own checks (e.g. "trip not found") inside a transaction.
// Throwing it makes withTransaction roll back, then it is mapped like a DB error.
export class E2Error extends Error {
  constructor(code, detail) {
    super(code);
    this.e2Code = code;
    this.detail = detail;
  }
}

// Unique-constraint names whose violation has a specific meaning.
const UNIQUE_CONSTRAINT_CODES = {
  bookings_one_active_per_seat: 'SEAT_TAKEN',
  location_updates_trip_id_seq_no_key: 'STALE',
  users_email_key: 'EMAIL_TAKEN',
};

// Codes raised by our triggers (003_triggers.sql) as the error message.
const TRIGGER_CODES = new Set(['INVALID_SEAT', 'TRIP_NOT_BOOKABLE', 'INVALID_STOP']);

// mapDbError: returns { error, detail } for errors we understand, or null for
// unexpected ones (those are real bugs or outages and should be thrown on).
export function mapDbError(err) {
  if (err instanceof E2Error) return { error: err.e2Code, detail: err.detail };
  switch (err.code) {
    case '23505': // unique_violation
      return { error: UNIQUE_CONSTRAINT_CODES[err.constraint] ?? 'DUPLICATE', detail: err.detail };
    case '23P01': // exclusion_violation: bus or driver double-booked in time
      return { error: 'RESOURCE_OVERLAP', detail: err.detail };
    case '23503': // foreign_key_violation: unknown trip/bus/stop/... id
      return { error: 'UNKNOWN_REFERENCE', detail: err.detail };
    case '23514': // check_violation: bad status value, negative number, ...
    case '23502': // not_null_violation
    case '22P02': // invalid_text_representation, e.g. "abc" for a number
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
      return { error: 'INVALID_VALUE', detail: err.detail ?? err.message };
    case 'P0001': // raise_exception from our triggers
      if (TRIGGER_CODES.has(err.message)) return { error: err.message, detail: err.detail };
      return null;
    default:
      return null;
  }
}
