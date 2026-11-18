// schedule.js (E2): the two data exchanges between E2 and E1 (handbook 4.12):
//   (5) E2 -> E1  getSnapshot: read-only copy of trips and resources
//   (6) E1 -> E2  commitSchedule: revised schedule saved as ONE transaction

import { withTransaction } from './pool.js';
import { E2Error, mapDbError } from './errors.js';

// A trip occupies its platform from this many minutes before sched_dep until
// sched_dep (decision D4).
export const PLATFORM_OCCUPY_MIN = 15;

// Trip columns E1 is allowed to change. Anything else in a change is refused,
// so a bug in E1 cannot overwrite e.g. route_id.
const CHANGEABLE_FIELDS = [
  'bus_id', 'driver_id', 'conductor_id', 'platform_id',
  'sched_dep', 'sched_arr', 'delay_min', 'status',
];

// validateChanges: checks the shape of changes[] before touching the DB.
// Returns null if fine, or a reason code.
function validateChanges(changes) {
  if (!Array.isArray(changes) || changes.length === 0) return 'NO_CHANGES';
  for (const change of changes) {
    if (!change || !Number.isInteger(change.trip_id)) return 'INVALID_CHANGE';
    const keys = Object.keys(change).filter((k) => k !== 'trip_id');
    if (keys.length === 0 || keys.some((k) => !CHANGEABLE_FIELDS.includes(k))) return 'INVALID_CHANGE';
  }
  return null;
}

// findPlatformClashes: lists pairs of non-cancelled trips on the same
// platform whose occupancy windows [dep - 15 min, dep) overlap, where at least
// one trip is in tripIds. Two such windows overlap exactly when the
// departures are less than 15 minutes apart.
// Why here and not as a constraint: the window uses interval arithmetic that
// PostgreSQL does not allow inside an exclusion constraint.
export async function findPlatformClashes(client, tripIds) {
  const { rows } = await client.query(
    `SELECT a.trip_id AS trip_id, b.trip_id AS other_trip_id, a.platform_id
       FROM trips a
       JOIN trips b ON b.platform_id = a.platform_id AND b.trip_id <> a.trip_id
      WHERE a.trip_id = ANY($1::int[])
        AND a.status <> 'CANCELLED' AND b.status <> 'CANCELLED'
        AND abs(extract(epoch FROM a.sched_dep - b.sched_dep)) < $2 * 60`,
    [tripIds, PLATFORM_OCCUPY_MIN],
  );
  return rows;
}

// commitSchedule (handbook: commit_schedule): applies E1's changes[] in one
// transaction, after E3 has granted the resource locks.
//   changes: [{ trip_id, bus_id?, driver_id?, conductor_id?, platform_id?,
//               sched_dep?, sched_arr?, delay_min?, status? }, ...]
//   options.event_id: if given, that disruption event moves IN_PROGRESS ->
//               RESOLVED in the same transaction.
// Returns { status: 'COMMITTED', trip_ids } or
//         { status: 'ROLLED_BACK', reason, detail } and then nothing changed.
// Checks: trips exist, no bus/driver overlap (deferred exclusion constraints,
// checked at COMMIT), no platform overlap, all CHECK/foreign-key rules.
export async function commitSchedule(changes, { event_id = null } = {}) {
  const invalid = validateChanges(changes);
  if (invalid) return { status: 'ROLLED_BACK', reason: invalid };

  try {
    const tripIds = await withTransaction(async (client) => {
      const ids = [...new Set(changes.map((c) => c.trip_id))].sort((a, b) => a - b);

      // Lock the affected trip rows in id order. Same order everywhere means
      // two commits can never deadlock waiting on each other.
      const locked = await client.query(
        'SELECT trip_id FROM trips WHERE trip_id = ANY($1::int[]) ORDER BY trip_id FOR UPDATE',
        [ids],
      );
      if (locked.rowCount !== ids.length) {
        const found = new Set(locked.rows.map((r) => r.trip_id));
        throw new E2Error('TRIP_NOT_FOUND', `Unknown trip(s): ${ids.filter((id) => !found.has(id)).join(', ')}`);
      }

      for (const change of changes) {
        const fields = CHANGEABLE_FIELDS.filter((f) => f in change);
        const setList = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
        await client.query(
          `UPDATE trips SET ${setList} WHERE trip_id = $1`,
          [change.trip_id, ...fields.map((f) => change[f])],
        );
      }

      const clashes = await findPlatformClashes(client, ids);
      if (clashes.length) {
        const c = clashes[0];
        throw new E2Error('PLATFORM_OVERLAP',
          `Trips ${c.trip_id} and ${c.other_trip_id} use platform ${c.platform_id} within ${PLATFORM_OCCUPY_MIN} min`);
      }

      if (event_id !== null) {
        const ev = await client.query(
          `UPDATE disruption_events SET status = 'RESOLVED'
            WHERE event_id = $1 AND status = 'IN_PROGRESS'`,
          [event_id],
        );
        if (ev.rowCount === 0) throw new E2Error('EVENT_NOT_IN_PROGRESS', `Event ${event_id}`);
      }
      return ids;
    });
    return { status: 'COMMITTED', trip_ids: tripIds };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { status: 'ROLLED_BACK', reason: mapped.error, detail: mapped.detail };
    throw err;
  }
}

// getSnapshot: everything E1 needs to solve one disruption, read at one
// consistent moment (REPEATABLE READ, read-only).
//   from, to: the time window (Date or ISO string).
// Returns { from, to, trips, buses, drivers, platforms, dependencies }.
// trips = non-cancelled, non-completed trips overlapping the window on ALL
// routes, because a replacement bus may be busy on another route. Each trip
// carries booked_seats (CONFIRMED bookings), used by the replacement cost
// rule (D4). dependencies = edges touching any of those trips; an edge may
// point to a trip outside the window, so E1 can ask for a wider window.
export async function getSnapshot({ from, to }) {
  return withTransaction(async (client) => {
    const trips = await client.query(
      `SELECT t.trip_id, t.route_id, t.bus_id, t.driver_id, t.conductor_id, t.platform_id,
              t.sched_dep, t.sched_arr, t.status, t.delay_min,
              (SELECT count(*)::int FROM bookings b
                WHERE b.trip_id = t.trip_id AND b.status = 'CONFIRMED') AS booked_seats
         FROM trips t
        WHERE t.sched_dep < $2 AND t.sched_arr > $1
          AND t.status NOT IN ('CANCELLED', 'COMPLETED')
        ORDER BY t.sched_dep, t.trip_id`,
      [from, to],
    );
    const tripIds = trips.rows.map((t) => t.trip_id);
    // One transaction client runs one query at a time, so these are awaited in
    // turn (running them "in parallel" on one client is deprecated in pg).
    const buses = await client.query('SELECT bus_id, registration_no, bus_type, capacity, status FROM buses ORDER BY bus_id');
    const drivers = await client.query('SELECT driver_id, name, status FROM drivers ORDER BY driver_id');
    const platforms = await client.query('SELECT platform_id, platform_code, status FROM platforms ORDER BY platform_id');
    const dependencies = await client.query(
      `SELECT prev_trip_id, next_trip_id, min_turnaround_min FROM trip_dependency
        WHERE prev_trip_id = ANY($1::int[]) OR next_trip_id = ANY($1::int[])
        ORDER BY prev_trip_id, next_trip_id`,
      [tripIds],
    );
    return {
      from, to,
      trips: trips.rows,
      buses: buses.rows,
      drivers: drivers.rows,
      platforms: platforms.rows,
      dependencies: dependencies.rows,
    };
  }, { isolation: 'REPEATABLE READ', readOnly: true });
}
