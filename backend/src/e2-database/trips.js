// trips.js (E2): trip details and lists for the three screens, trip state
// changes, new trips, bookings per passenger, and the operator's lists of
// disruptions and feedback.

import { pool, withTransaction } from './pool.js';
import { E2Error, mapDbError } from './errors.js';
import { findPlatformClashes } from './schedule.js';
import { config } from '../config.js';

// TRIP_SUMMARY: columns shown for a trip on every screen, with readable
// names for its route, bus, driver, conductor and platform, the number of
// seats sold, and the last check-in. Expects the alias t for trips.
const TRIP_SUMMARY = `
  t.trip_id, t.route_id, r.name AS route_name, t.status, t.delay_min,
  t.sched_dep, t.sched_arr, t.updated_at,
  t.bus_id, bu.registration_no, bu.capacity,
  t.driver_id, d.name AS driver_name,
  t.conductor_id, cu.name AS conductor_name,
  t.platform_id, p.platform_code,
  (SELECT count(*)::int FROM bookings bk WHERE bk.trip_id = t.trip_id AND bk.status = 'CONFIRMED') AS booked_seats,
  (SELECT count(*)::int FROM bookings bk WHERE bk.trip_id = t.trip_id AND bk.status = 'CONFIRMED'
                                           AND bk.channel = 'ON_SPOT') AS on_spot_seats,
  (SELECT json_build_object('stop_id', lu.stop_id, 'stop_name', s.name, 'event', lu.event,
                            'reported_at', lu.reported_at, 'seq_no', lu.seq_no)
     FROM location_updates lu JOIN stops s ON s.stop_id = lu.stop_id
    WHERE lu.trip_id = t.trip_id ORDER BY lu.seq_no DESC LIMIT 1) AS last_location`;

const TRIP_JOINS = `
  FROM trips t
  JOIN routes r     ON r.route_id = t.route_id
  JOIN buses bu     ON bu.bus_id = t.bus_id
  JOIN drivers d    ON d.driver_id = t.driver_id
  LEFT JOIN conductors c ON c.conductor_id = t.conductor_id
  LEFT JOIN users cu     ON cu.user_id = c.user_id
  LEFT JOIN platforms p  ON p.platform_id = t.platform_id`;

// The calendar day (in config.timezone) of a trip's departure.
const ON_DAY = `t.sched_dep >= ($1::date)::timestamp AT TIME ZONE $2
            AND t.sched_dep <  ($1::date + 1)::timestamp AT TIME ZONE $2`;

// today: 'YYYY-MM-DD' in the app's time zone (default for day lists).
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date());
}

// getTripDetail: one trip with its summary and its stop-by-stop timetable
// (scheduled time at each stop = sched_dep + offset). null if not found.
// Used for the trip status screen and GET /api/trips/{id}/status polling.
export async function getTripDetail(trip_id) {
  const { rows } = await pool.query(`SELECT ${TRIP_SUMMARY} ${TRIP_JOINS} WHERE t.trip_id = $1`, [trip_id]);
  if (!rows[0]) return null;
  const stops = await pool.query(
    `SELECT rs.stop_order, rs.stop_id, s.name AS stop_name, rs.sched_offset_min,
            t.sched_dep + make_interval(mins => rs.sched_offset_min) AS sched_at
       FROM trips t
       JOIN route_stops rs ON rs.route_id = t.route_id
       JOIN stops s        ON s.stop_id = rs.stop_id
      WHERE t.trip_id = $1
      ORDER BY rs.stop_order`,
    [trip_id],
  );
  return { ...rows[0], stops: stops.rows };
}

// listTrips: trips departing on `date`, optionally only one conductor's.
// Used by the operator dashboard and the conductor's "my trips" list.
export async function listTrips({ date = today(), conductor_id = null } = {}) {
  const { rows } = await pool.query(
    `SELECT ${TRIP_SUMMARY} ${TRIP_JOINS}
      WHERE ${ON_DAY} AND ($3::int IS NULL OR t.conductor_id = $3)
      ORDER BY t.sched_dep, t.trip_id`,
    [date, config.timezone, conductor_id],
  );
  return rows;
}

// getStopOrder: where `stop_id` is on the trip's route, and where the last
// check-in was. Used by E4 to refuse a check-in at a stop that is not on
// the route or is earlier than the last one (handbook 4.19 INVALID_STOP).
// Returns { on_route, stop_order, last_stop_order (final stop of the route),
// previous_stop_order and previous_seq_no (of the latest check-in, or null) },
// or null if no trip.
export async function getStopOrder(trip_id, stop_id) {
  const { rows } = await pool.query(
    `SELECT t.trip_id,
            (SELECT rs.stop_order FROM route_stops rs WHERE rs.route_id = t.route_id AND rs.stop_id = $2) AS stop_order,
            (SELECT max(rs.stop_order) FROM route_stops rs WHERE rs.route_id = t.route_id) AS last_stop_order,
            prev.stop_order AS previous_stop_order, prev.seq_no AS previous_seq_no
       FROM trips t
       LEFT JOIN LATERAL (
         SELECT rs.stop_order, lu.seq_no FROM location_updates lu
           JOIN route_stops rs ON rs.route_id = t.route_id AND rs.stop_id = lu.stop_id
          WHERE lu.trip_id = t.trip_id ORDER BY lu.seq_no DESC LIMIT 1) prev ON true
      WHERE t.trip_id = $1`,
    [trip_id, stop_id],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    on_route: r.stop_order !== null,
    stop_order: r.stop_order,
    last_stop_order: r.last_stop_order,
    previous_stop_order: r.previous_stop_order,
    previous_seq_no: r.previous_seq_no,
  };
}

// updateTripState: moves a trip to a new status and/or delay, but only if
// its current status is one of `from` (so two requests cannot both apply a
// transition that is valid only once). Bookings follow the trip in the same
// transaction (handbook booking state diagram): COMPLETED trip -> CONFIRMED
// bookings COMPLETED; CANCELLED trip -> CONFIRMED bookings CANCELLED.
// Returns { ok: true, trip_id, status, delay_min, bookings_changed } or
// { ok: false, error } with TRIP_NOT_FOUND or INVALID_TRIP_STATE.
export async function updateTripState(trip_id, { from, status = null, delay_min = null }) {
  try {
    return await withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE trips SET status = COALESCE($3, status), delay_min = COALESCE($4, delay_min)
          WHERE trip_id = $1 AND status = ANY($2::text[])
          RETURNING trip_id, status, delay_min`,
        [trip_id, from, status, delay_min],
      );
      if (!rows[0]) {
        const exists = await client.query('SELECT status FROM trips WHERE trip_id = $1', [trip_id]);
        return exists.rowCount
          ? { ok: false, error: 'INVALID_TRIP_STATE', detail: `Trip is ${exists.rows[0].status}` }
          : { ok: false, error: 'TRIP_NOT_FOUND' };
      }
      let bookings_changed = 0;
      if (status === 'COMPLETED' || status === 'CANCELLED') {
        const b = await client.query(
          `UPDATE bookings SET status = $2 WHERE trip_id = $1 AND status = 'CONFIRMED'`,
          [trip_id, status],
        );
        bookings_changed = b.rowCount;
      }
      return { ok: true, ...rows[0], bookings_changed };
    });
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// getNextAffectedDeparture: decision D12, the EDF deadline of a disruption
// on this trip = scheduled departure of the next affected trip: the trip
// itself if it has not left yet, otherwise the next trip of the same bus or
// driver, or a dependent trip. Falls back to the trip's arrival time.
// Returns a Date, or null if the trip does not exist.
export async function getNextAffectedDeparture(trip_id) {
  const { rows } = await pool.query(
    `SELECT t.sched_arr,
            CASE WHEN t.status = 'SCHEDULED' THEN t.sched_dep END AS own_dep,
            (SELECT min(n.sched_dep) FROM trips n
              WHERE n.trip_id <> t.trip_id AND n.sched_dep >= t.sched_dep
                AND n.status NOT IN ('CANCELLED', 'COMPLETED')
                AND (n.bus_id = t.bus_id OR n.driver_id = t.driver_id
                     OR EXISTS (SELECT 1 FROM trip_dependency e
                                 WHERE e.prev_trip_id = t.trip_id AND e.next_trip_id = n.trip_id))) AS next_dep
       FROM trips t WHERE t.trip_id = $1`,
    [trip_id],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return r.own_dep ?? r.next_dep ?? r.sched_arr;
}

// createTrip: adds a trip to the timetable (operator). Same rules as
// commit_schedule: bus/driver overlap (exclusion constraints, at COMMIT)
// and platform 15-min rule (D4) are checked in the same transaction.
// Returns { ok: true, trip_id } or { ok: false, error, detail }.
export async function createTrip({ route_id, bus_id, driver_id, conductor_id = null, platform_id = null, sched_dep, sched_arr }) {
  try {
    const trip_id = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO trips (route_id, bus_id, driver_id, conductor_id, platform_id, sched_dep, sched_arr)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING trip_id`,
        [route_id, bus_id, driver_id, conductor_id, platform_id, sched_dep, sched_arr],
      );
      const id = rows[0].trip_id;
      const clashes = await findPlatformClashes(client, [id]);
      if (clashes.length) throw new E2Error('PLATFORM_OVERLAP', `Platform clash with trip ${clashes[0].other_trip_id}`);
      return id;
    });
    return { ok: true, trip_id };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// getBooking: one booking (to check who owns it before cancelling), or null.
export async function getBooking(booking_id) {
  const { rows } = await pool.query(
    'SELECT booking_id, trip_id, seat_no, user_id, conductor_id, channel, status FROM bookings WHERE booking_id = $1',
    [booking_id],
  );
  return rows[0] ?? null;
}

// listBookingsByUser: a passenger's own bookings with trip details, newest
// trip first (handbook 4.20: "Passenger: search and own bookings only").
export async function listBookingsByUser(user_id) {
  const { rows } = await pool.query(
    `SELECT b.booking_id, b.trip_id, b.seat_no, b.passenger_name, b.channel, b.fare, b.status,
            b.created_at, r.name AS route_name, t.sched_dep, t.sched_arr, t.status AS trip_status, t.delay_min
       FROM bookings b
       JOIN trips t  ON t.trip_id = b.trip_id
       JOIN routes r ON r.route_id = t.route_id
      WHERE b.user_id = $1
      ORDER BY t.sched_dep DESC, b.booking_id DESC`,
    [user_id],
  );
  return rows;
}

// listDisruptions: disruption events with their trip, optionally filtered by
// status list; open ones (PENDING, IN_PROGRESS) are what the operator acts on.
export async function listDisruptions({ statuses = null } = {}) {
  const { rows } = await pool.query(
    `SELECT e.event_id, e.trip_id, e.type, e.source, e.status, e.delay_min, e.feedback_id,
            e.created_at, e.updated_at, r.name AS route_name, t.sched_dep, t.status AS trip_status
       FROM disruption_events e
       JOIN trips t  ON t.trip_id = e.trip_id
       JOIN routes r ON r.route_id = t.route_id
      WHERE $1::text[] IS NULL OR e.status = ANY($1::text[])
      ORDER BY e.created_at DESC, e.event_id DESC`,
    [statuses],
  );
  return rows;
}

// listFeedback: conductor feedback with trip and conductor names, optionally
// only PENDING (not yet acknowledged by the operator).
export async function listFeedback({ ack_status = null, limit = 100 } = {}) {
  const { rows } = await pool.query(
    `SELECT f.feedback_id, f.trip_id, f.type, f.remark, f.ack_status, f.created_at,
            f.conductor_id, u.name AS conductor_name, r.name AS route_name
       FROM feedback f
       JOIN trips t      ON t.trip_id = f.trip_id
       JOIN routes r     ON r.route_id = t.route_id
       JOIN conductors c ON c.conductor_id = f.conductor_id
       JOIN users u      ON u.user_id = c.user_id
      WHERE $1::text IS NULL OR f.ack_status = $1
      ORDER BY f.created_at DESC, f.feedback_id DESC
      LIMIT $2`,
    [ack_status, limit],
  );
  return rows;
}

// acknowledgeFeedback: operator has seen this feedback. Returns the row or
// { ok: false, error: 'NOT_FOUND' }.
export async function acknowledgeFeedback(feedback_id) {
  const { rows } = await pool.query(
    `UPDATE feedback SET ack_status = 'ACKNOWLEDGED' WHERE feedback_id = $1
     RETURNING feedback_id, ack_status`,
    [feedback_id],
  );
  return rows[0] ? { ok: true, ...rows[0] } : { ok: false, error: 'NOT_FOUND' };
}

// getDashboard: everything the operator screen shows for one day: trips with
// status and last location, open disruption events, unacknowledged
// feedback, and counts per trip status.
export async function getDashboard({ date = today() } = {}) {
  const [trips, events, feedback] = await Promise.all([
    listTrips({ date }),
    listDisruptions({ statuses: ['PENDING', 'IN_PROGRESS'] }),
    listFeedback({ ack_status: 'PENDING' }),
  ]);
  const counts = {};
  for (const t of trips) counts[t.status] = (counts[t.status] ?? 0) + 1;
  return { date, counts, trips, open_events: events, pending_feedback: feedback };
}
