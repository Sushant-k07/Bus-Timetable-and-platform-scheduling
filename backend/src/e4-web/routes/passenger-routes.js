// passenger-routes.js (E4): search, own bookings, and the conductor's trip list.
//   GET  /api/stops                        all stops (for the search form)  public
//   GET  /api/routes?from=&to=&date=       trip search (FR-01)              public
//   GET  /api/bookings/mine                own bookings                     passenger
//   POST /api/bookings/{booking_id}/cancel cancel a booking                 passenger (own) / operator
//   GET  /api/conductor/trips?date=        trips assigned to me             conductor

import { Router } from 'express';
import * as e2 from '../../e2-database/index.js';
import { ApiError, fail } from '../errors.js';
import { requireRole } from '../auth.js';
import * as v from '../validate.js';

// passengerRoutes: builds the router mounted at /api.
export function passengerRoutes({ e3, notifier }) {
  const r = Router();

  // stops: id and name of every stop, for the from / to drop-downs.
  r.get('/stops', async (req, res) => {
    res.json(await e2.listRows('stops'));
  });

  // routes: trips that go from stop `from` to a LATER stop `to` on `date`
  // (S4 contract: 200 [{ trip_id, dep, arr, available_seats }]). Full trips
  // are listed with available_seats 0 so the screen can suggest another.
  r.get('/routes', async (req, res) => {
    const from = v.id(req.query.from, 'from');
    const to = v.id(req.query.to, 'to');
    const date = v.date(req.query.date, 'date') ?? e2.today();
    const trips = await e2.searchTrips({ from_stop_id: from, to_stop_id: to, date });
    res.json(trips.map((t) => ({
      trip_id: t.trip_id,
      route_id: t.route_id,
      route_name: t.route_name,
      dep: t.dep_at_from,
      arr: t.arr_at_to,
      available_seats: t.seats_available,
      capacity: t.capacity,
      fare: t.fare,
      status: t.status,
      delay_min: t.delay_min,
    })));
  });

  // mine: the logged-in passenger's bookings.
  r.get('/bookings/mine', requireRole('PASSENGER'), async (req, res) => {
    res.json(await e2.listBookingsByUser(req.user.user_id));
  });

  // cancel: a passenger cancels their own booking; the operator any booking
  // (booking state diagram: "Cancelled by passenger or operator"). The seat
  // can then be sold again (D8).
  r.post('/bookings/:booking_id/cancel', requireRole('PASSENGER', 'OPERATOR'), async (req, res) => {
    const booking = await e2.getBooking(v.id(req.params.booking_id, 'booking_id'));
    if (!booking) throw new ApiError(404, 'NOT_FOUND', 'No such booking');
    if (req.user.role === 'PASSENGER' && booking.user_id !== req.user.user_id) {
      throw new ApiError(403, 'FORBIDDEN', 'You can only cancel your own bookings');
    }
    const result = await e3.cancelBooking(booking.booking_id);
    if (!result.ok) throw fail(result);
    notifier.publishTrip(booking.trip_id, 'trip.seats.updated', { seat_no: booking.seat_no, booked: false });
    res.json({ booking_id: booking.booking_id, status: 'CANCELLED' });
  });

  // conductor trips: the logged-in conductor's trips on `date` (default today).
  r.get('/conductor/trips', requireRole('CONDUCTOR'), async (req, res) => {
    const date = v.date(req.query.date, 'date') ?? e2.today();
    res.json(await e2.listTrips({ date, conductor_id: req.user.conductor_id }));
  });

  return r;
}
