// errors.js (E4): one error format for every API response
// (handbook 4.19 / 4.20): { error: CODE, message }.
// 400 invalid input, 401 not logged in, 403 not allowed, 404 not found,
// 409 conflict (e.g. SEAT_TAKEN), 422 INVALID_STOP / INVALID_SEAT.

// ApiError: thrown by route handlers; the error middleware turns it into a
// response. Express 5 passes errors from async handlers on automatically.
export class ApiError extends Error {
  constructor(status, code, message = code, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// HTTP status for each reason code coming back from E2 / E3.
const STATUS_BY_CODE = {
  INVALID_VALUE: 400,
  UNKNOWN_REFERENCE: 400,
  INVALID_CHANGE: 400,
  NO_CHANGES: 400,
  INVALID_CREDENTIALS: 401,
  NOT_FOUND: 404,
  TRIP_NOT_FOUND: 404,
  SEAT_TAKEN: 409,
  TRIP_NOT_BOOKABLE: 409,
  TRIP_NOT_ACTIVE: 409,
  BOOKING_NOT_ACTIVE: 409,
  INVALID_EVENT_STATE: 409,
  INVALID_TRIP_STATE: 409,
  RESOURCE_OVERLAP: 409,
  PLATFORM_OVERLAP: 409,
  EMAIL_TAKEN: 409,
  DUPLICATE: 409,
  INVALID_SEAT: 422,
  INVALID_STOP: 422,
  LOCK_TIMEOUT: 503,
  LOCK_REJECTED: 503,
};

// fail: builds an ApiError from an engine result { error | reason, detail }.
export function fail(result) {
  const code = result.error ?? result.reason ?? 'ERROR';
  return new ApiError(STATUS_BY_CODE[code] ?? 500, code, result.detail ?? code);
}

// notFound: the response for unknown /api paths.
export function notFound(req, res) {
  res.status(404).json({ error: 'NOT_FOUND', message: `No route ${req.method} ${req.path}` });
}

// errorHandler: last Express middleware. Known errors get their status;
// broken JSON bodies get 400; anything else is a bug: logged, and the
// client gets a plain 500 without internal details.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
    return;
  }
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'INVALID_JSON', message: 'Request body is not valid JSON' });
    return;
  }
  // PostgreSQL not reachable (container stopped) or pool timed out.
  if (err.code === 'ECONNREFUSED' || /timeout exceeded when trying to connect/i.test(err.message ?? '')) {
    res.status(503).json({ error: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable, please try again shortly' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Something went wrong on the server' });
}
