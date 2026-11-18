// queries.js (E2): read-only queries for E4 (handbook 4.12 (9) and (8)):
// passenger search, seat map, last known location.

import { pool } from './pool.js';
import { config } from '../config.js';

// searchTrips (FR-01, FR-08): trips that pass stop from_stop_id and LATER
// stop to_stop_id on the given calendar day (in config.timezone), with the
// times at those two stops and the number of free seats.
// Full trips are included with seats_available = 0 so the screen can offer
// the next bus that still has seats (FR-08). Fare = routes.base_fare (D4).
//   date: 'YYYY-MM-DD'
export async function searchTrips({ from_stop_id, to_stop_id, date }) {
  const { rows } = await pool.query(
    `SELECT t.trip_id, r.route_id, r.name AS route_name, t.status, t.delay_min,
            t.sched_dep + make_interval(mins => a.sched_offset_min) AS dep_at_from,
            t.sched_dep + make_interval(mins => b.sched_offset_min) AS arr_at_to,
            r.base_fare AS fare,
            bu.capacity,
            bu.capacity - (SELECT count(*)::int FROM bookings bk
                            WHERE bk.trip_id = t.trip_id AND bk.status = 'CONFIRMED') AS seats_available
       FROM route_stops a
       JOIN route_stops b ON b.route_id = a.route_id AND b.stop_order > a.stop_order
       JOIN routes r      ON r.route_id = a.route_id
       JOIN trips t       ON t.route_id = r.route_id
       JOIN buses bu      ON bu.bus_id = t.bus_id
      WHERE a.stop_id = $1 AND b.stop_id = $2
        AND t.sched_dep >= ($3::date)::timestamp AT TIME ZONE $4
        AND t.sched_dep <  ($3::date + 1)::timestamp AT TIME ZONE $4
        AND t.status IN ('SCHEDULED', 'RUNNING', 'DELAYED')
      ORDER BY dep_at_from, t.trip_id`,
    [from_stop_id, to_stop_id, date, config.timezone],
  );
  return rows;
}

// getTrip: one trip row (resources, times, status, delay), or null.
// Used by E1's solver to choose the snapshot time window around the trip,
// and later by E4 for trip status.
export async function getTrip(trip_id) {
  const { rows } = await pool.query(
    `SELECT trip_id, route_id, bus_id, driver_id, conductor_id, platform_id,
            sched_dep, sched_arr, status, delay_min
       FROM trips WHERE trip_id = $1`,
    [trip_id],
  );
  return rows[0] ?? null;
}

// getTripSeats: seat map of one trip: capacity and which seats are taken.
// Returns { trip_id, capacity, booked_seats: [numbers] } or null if no such trip.
export async function getTripSeats(trip_id) {
  const { rows } = await pool.query(
    `SELECT t.trip_id, bu.capacity,
            COALESCE(array_agg(bk.seat_no ORDER BY bk.seat_no)
                     FILTER (WHERE bk.seat_no IS NOT NULL), '{}') AS booked_seats
       FROM trips t
       JOIN buses bu ON bu.bus_id = t.bus_id
       LEFT JOIN bookings bk ON bk.trip_id = t.trip_id AND bk.status = 'CONFIRMED'
      WHERE t.trip_id = $1
      GROUP BY t.trip_id, bu.capacity`,
    [trip_id],
  );
  return rows[0] ?? null;
}

// getLastLocation: the latest check-in of a trip (highest seq_no), with the
// stop name, or null if the conductor has not checked in yet.
export async function getLastLocation(trip_id) {
  const { rows } = await pool.query(
    `SELECT lu.trip_id, lu.stop_id, s.name AS stop_name, lu.event, lu.reported_at, lu.seq_no
       FROM location_updates lu JOIN stops s ON s.stop_id = lu.stop_id
      WHERE lu.trip_id = $1
      ORDER BY lu.seq_no DESC
      LIMIT 1`,
    [trip_id],
  );
  return rows[0] ?? null;
}
