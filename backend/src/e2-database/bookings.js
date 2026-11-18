// bookings.js (E2): seat booking writes for both channels (ONLINE, ON_SPOT).
// E3 calls bookSeat while it holds the seat lock (handbook 4.19 book_seat).
// Even without E3, the partial unique index bookings_one_active_per_seat
// guarantees that only one CONFIRMED booking per seat can ever exist (NFR-08).

import { pool, withTransaction } from './pool.js';
import { mapDbError } from './errors.js';

// findByRequestId: returns the booking created earlier with this
// client_request_id, or null.
// Why: a conductor phone that was offline resends the same request; we must
// answer with the original booking instead of selling a second ticket.
async function findByRequestId(db, clientRequestId) {
  const { rows } = await db.query(
    `SELECT booking_id, trip_id, seat_no, status, fare
       FROM bookings WHERE client_request_id = $1`,
    [clientRequestId],
  );
  return rows[0] ?? null;
}

// bookSeat (handbook: book_seat): stores one booking in a single transaction.
// Returns { ok: true, booking_id, status, fare, duplicate } on success, or
// { ok: false, error, detail } where error is SEAT_TAKEN, INVALID_SEAT,
// TRIP_NOT_FOUND, TRIP_NOT_BOOKABLE, UNKNOWN_REFERENCE or INVALID_VALUE.
// Fare = routes.base_fare of the trip's route (decision D4).
export async function bookSeat({
  trip_id, seat_no, passenger_name, channel,
  user_id = null, conductor_id = null, client_request_id,
}) {
  try {
    return await withTransaction(async (client) => {
      const earlier = await findByRequestId(client, client_request_id);
      if (earlier) return { ok: true, duplicate: true, ...earlier };

      // FOR SHARE locks the trip row: the trip's bus (and so its seat count)
      // cannot be changed by commit_schedule until this booking commits.
      const trip = await client.query(
        `SELECT r.base_fare
           FROM trips t JOIN routes r ON r.route_id = t.route_id
          WHERE t.trip_id = $1
          FOR SHARE OF t`,
        [trip_id],
      );
      if (trip.rowCount === 0) return { ok: false, error: 'TRIP_NOT_FOUND' };

      // Seat range and trip status are checked by trigger bookings_check_seat.
      const { rows } = await client.query(
        `INSERT INTO bookings
           (trip_id, seat_no, user_id, passenger_name, channel, conductor_id, fare, client_request_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING booking_id, trip_id, seat_no, status, fare`,
        [trip_id, seat_no, user_id, passenger_name, channel, conductor_id,
          trip.rows[0].base_fare, client_request_id],
      );
      return { ok: true, duplicate: false, ...rows[0] };
    });
  } catch (err) {
    // The same request arrived twice at the same instant; the other copy won.
    if (err.code === '23505' && err.constraint === 'bookings_client_request_id_key') {
      const earlier = await findByRequestId(pool, client_request_id);
      if (earlier) return { ok: true, duplicate: true, ...earlier };
    }
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// cancelBooking: marks a CONFIRMED booking as CANCELLED so the seat can be
// sold again (decision D8). Returns { ok: true, booking_id } or
// { ok: false, error: 'BOOKING_NOT_ACTIVE' } if it does not exist or is not
// confirmed. Who may cancel is checked by E4, not here.
export async function cancelBooking(booking_id) {
  const { rows } = await pool.query(
    `UPDATE bookings SET status = 'CANCELLED'
      WHERE booking_id = $1 AND status = 'CONFIRMED'
      RETURNING booking_id`,
    [booking_id],
  );
  return rows.length ? { ok: true, booking_id: rows[0].booking_id } : { ok: false, error: 'BOOKING_NOT_ACTIVE' };
}
