// conductor-events.js (E2): stores conductor check-ins and feedback, and the
// disruption events created from them (handbook 4.15, 4.17, 4.19).
// E3 calls these after its stale-update filter and queue (handbook 4.12 (2)).

import { pool } from './pool.js';
import { mapDbError } from './errors.js';

// storeLocationUpdate: saves one stop check-in.
// Returns { accepted: true, update_id, scheduled_at } where scheduled_at is
// when the bus was due at that stop (trip sched_dep + stop offset), so the
// caller can compute delay; or { accepted: false, reason } with reason
// INVALID_STOP (stop not on route, from trigger), STALE (this seq_no was
// already stored), UNKNOWN_REFERENCE or INVALID_VALUE.
export async function storeLocationUpdate({ trip_id, stop_id, conductor_id, event, reported_at, seq_no }) {
  try {
    const { rows } = await pool.query(
      `WITH inserted AS (
         INSERT INTO location_updates (trip_id, stop_id, conductor_id, event, reported_at, seq_no)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING update_id, trip_id, stop_id
       )
       SELECT i.update_id,
              t.sched_dep + make_interval(mins => rs.sched_offset_min) AS scheduled_at
         FROM inserted i
         JOIN trips t        ON t.trip_id = i.trip_id
         JOIN route_stops rs ON rs.route_id = t.route_id AND rs.stop_id = i.stop_id`,
      [trip_id, stop_id, conductor_id, event, reported_at, seq_no],
    );
    return { accepted: true, ...rows[0] };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { accepted: false, reason: mapped.error, detail: mapped.detail };
    throw err;
  }
}

// storeFeedback: saves one conductor feedback message.
// Returns { ok: true, feedback_id, duplicate } (duplicate = true when this
// client_request_id was already stored, e.g. a resend after network loss),
// or { ok: false, error, detail }.
export async function storeFeedback({ trip_id, conductor_id, type, remark = null, client_request_id }) {
  try {
    const { rows } = await pool.query(
      `INSERT INTO feedback (trip_id, conductor_id, type, remark, client_request_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (client_request_id) DO NOTHING
       RETURNING feedback_id`,
      [trip_id, conductor_id, type, remark, client_request_id],
    );
    if (rows.length) return { ok: true, duplicate: false, feedback_id: rows[0].feedback_id };
    const earlier = await pool.query(
      'SELECT feedback_id FROM feedback WHERE client_request_id = $1',
      [client_request_id],
    );
    return { ok: true, duplicate: true, feedback_id: earlier.rows[0].feedback_id };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// openDisruptionEvent: creates a DELAY or BREAKDOWN event for a trip, or, if
// that trip already has an open (PENDING / IN_PROGRESS) event of the same
// type, merges into it ("Duplicate report: merged into the same event",
// handbook 4.17). A newer delay_min replaces the older one.
// Returns { ok: true, event_id, status, merged } or { ok: false, error, detail }.
export async function openDisruptionEvent({ trip_id, type, source, feedback_id = null, delay_min = null }) {
  try {
    const { rows } = await pool.query(
      `INSERT INTO disruption_events (trip_id, feedback_id, source, type, delay_min)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (trip_id, type) WHERE status IN ('PENDING', 'IN_PROGRESS')
       DO UPDATE SET delay_min = COALESCE(EXCLUDED.delay_min, disruption_events.delay_min)
       RETURNING event_id, status, (xmax <> 0) AS merged`,
      [trip_id, feedback_id, source, type, delay_min],
    );
    return { ok: true, ...rows[0] };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// updateDisruptionStatus: moves an event from one of the `from` statuses to
// `to`, e.g. operator approval PENDING -> IN_PROGRESS, or dismiss
// PENDING -> DISMISSED, or E1 result IN_PROGRESS -> NO_FEASIBLE.
// Why the `from` guard: two operators clicking at once must not both approve.
// Returns { ok: true, event_id, status } or { ok: false, error: 'INVALID_EVENT_STATE' }.
export async function updateDisruptionStatus(event_id, { from, to }) {
  try {
    const { rows } = await pool.query(
      `UPDATE disruption_events SET status = $3
        WHERE event_id = $1 AND status = ANY($2::text[])
        RETURNING event_id, trip_id, type, delay_min, status`,
      [event_id, from, to],
    );
    return rows.length ? { ok: true, ...rows[0] } : { ok: false, error: 'INVALID_EVENT_STATE' };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}
