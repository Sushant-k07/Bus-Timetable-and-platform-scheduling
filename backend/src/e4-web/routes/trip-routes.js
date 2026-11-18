// trip-routes.js (E4): everything under /api/trips/{trip_id} (handbook 4.19
// and the S4 portfolio contract, D3).
//   GET  /seats       seat map                              any logged-in user
//   GET  /status      trip status for 10 s polling          any logged-in user
//   POST /bookings    online (passenger) / on-spot (conductor) booking
//   POST /location    stop check-in                          assigned conductor
//   POST /feedback    live feedback                          assigned conductor
//   POST /cancel      cancel the trip (D14)                  operator

import { Router } from 'express';
import * as e2 from '../../e2-database/index.js';
import { ApiError, fail } from '../errors.js';
import { requireRole, requireAssignedConductor } from '../auth.js';
import { nextState, statesAllowing } from '../trip-state.js';
import * as v from '../validate.js';

const FEEDBACK_TYPES = ['DELAY', 'BREAKDOWN', 'OVERCROWDED', 'ROAD_BLOCK', 'ON_TIME'];

// loadTrip: the trip from the URL, or 404.
async function loadTrip(req) {
  const trip_id = v.id(req.params.trip_id, 'trip_id');
  const trip = await e2.getTrip(trip_id);
  if (!trip) throw new ApiError(404, 'TRIP_NOT_FOUND', `Trip ${trip_id} does not exist`);
  return trip;
}

// requireActive: check-ins and feedback only make sense on a trip that has
// not finished or been cancelled.
function requireActive(trip) {
  if (trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
    throw new ApiError(409, 'TRIP_NOT_ACTIVE', `Trip ${trip.trip_id} is ${trip.status}`);
  }
}

// tripRoutes: builds the router; e3 = the concurrency engine, notifier = live updates.
export function tripRoutes({ e3, notifier }) {
  const r = Router({ mergeParams: true });

  // seats: the seat map, one entry per seat of the trip's bus:
  // 200 [{ seat_no, status: FREE | BOOKED }] (S4 portfolio contract).
  r.get('/:trip_id/seats', requireRole(), async (req, res) => {
    const seats = await e2.getTripSeats(v.id(req.params.trip_id, 'trip_id'));
    if (!seats) throw new ApiError(404, 'TRIP_NOT_FOUND', 'No such trip');
    const taken = new Set(seats.booked_seats);
    res.json(Array.from({ length: seats.capacity }, (_, i) => ({ seat_no: i + 1, status: taken.has(i + 1) ? 'BOOKED' : 'FREE' })));
  });

  // status: the polling fallback when the WebSocket is down (every 10 s).
  r.get('/:trip_id/status', requireRole(), async (req, res) => {
    const detail = await e2.getTripDetail(v.id(req.params.trip_id, 'trip_id'));
    if (!detail) throw new ApiError(404, 'TRIP_NOT_FOUND', 'No such trip');
    res.json({ ...detail, seats_available: detail.capacity - detail.booked_seats });
  });

  // bookings: passengers book ONLINE for themselves; conductors sell ON_SPOT
  // tickets on their own trips (FR-10). E3 serialises requests per seat and
  // E2 inserts in one transaction: 201, or 409 SEAT_TAKEN for the loser.
  // A resend with the same client_request_id returns the same booking (200).
  r.post('/:trip_id/bookings', requireRole('PASSENGER', 'CONDUCTOR'), async (req, res) => {
    const trip = await loadTrip(req);
    const body = req.body ?? {};
    const isConductor = req.user.role === 'CONDUCTOR';
    const channel = isConductor ? 'ON_SPOT' : 'ONLINE';
    if (body.channel !== undefined && body.channel !== channel) {
      throw new ApiError(403, 'FORBIDDEN', `${req.user.role} can only make ${channel} bookings`);
    }
    if (isConductor) requireAssignedConductor(req.user, trip);
    const result = await e3.bookSeat({
      trip_id: trip.trip_id,
      seat_no: v.int(body.seat_no, 'seat_no', { min: 1, max: 999 }),
      passenger_name: v.text(body.passenger_name, 'passenger_name', { max: 100, required: false })
        ?? (isConductor ? 'Walk-in passenger' : req.user.name),
      channel,
      user_id: isConductor ? null : req.user.user_id,
      conductor_id: isConductor ? req.user.conductor_id : null,
      client_request_id: v.text(body.client_request_id, 'client_request_id', { max: 64 }),
    });
    if (!result.ok) throw fail(result);
    if (!result.duplicate) notifier.publishTrip(trip.trip_id, 'trip.seats.updated', { seat_no: result.seat_no, booked: true });
    res.status(result.duplicate ? 200 : 201).json({
      booking_id: result.booking_id, status: result.status, seat_no: result.seat_no, fare: result.fare,
    });
  });

  // location: stop check-in instead of GPS (FR-11). E4 checks the stop is on
  // the route and not behind the last check-in; E3 drops stale seq_no and
  // stores it in order; then the trip state follows (RUNNING / DELAYED /
  // COMPLETED) and everyone watching the trip is told.
  r.post('/:trip_id/location', requireRole('CONDUCTOR'), async (req, res) => {
    const trip = await loadTrip(req);
    requireAssignedConductor(req.user, trip);
    requireActive(trip);
    const body = req.body ?? {};
    const update = {
      trip_id: trip.trip_id,
      conductor_id: req.user.conductor_id,
      stop_id: v.id(body.stop_id, 'stop_id'),
      event: v.oneOf(body.event, 'event', ['ARRIVED', 'DEPARTED']),
      reported_at: v.time(body.reported_at, 'reported_at'),
      seq_no: v.int(body.seq_no, 'seq_no', { min: 1, max: 1_000_000 }),
    };

    const order = await e2.getStopOrder(trip.trip_id, update.stop_id);
    if (!order.on_route) {
      throw new ApiError(422, 'INVALID_STOP', `Stop ${update.stop_id} is not on route ${trip.route_id}`);
    }
    // A backward stop is refused, but only for a NEW check-in (higher seq_no):
    // an old one resent after the network came back is answered STALE by E3.
    const isNew = order.previous_seq_no === null || update.seq_no > order.previous_seq_no;
    if (isNew && order.previous_stop_order !== null && order.stop_order < order.previous_stop_order) {
      throw new ApiError(422, 'INVALID_STOP', `Stop ${update.stop_id} is earlier than the last check-in`);
    }
    const arrivedAtLastStop = update.event === 'ARRIVED' && order.stop_order === order.last_stop_order;

    // Runs inside E3's queue right after the check-in is stored, so trip
    // states change in the same order as the check-ins.
    const onStored = async ({ delay_min }) => {
      const fresh = await e2.getTrip(trip.trip_id);
      const status = nextState(fresh.status, 'CHECK_IN', { delay_min, arrivedAtLastStop });
      if (!status) return { status: fresh.status, changed: false };
      const saved = await e3.updateTripState(trip.trip_id, { from: [fresh.status], status, delay_min });
      return saved.ok ? { status: saved.status, changed: saved.status !== fresh.status } : { status: fresh.status, changed: false };
    };

    const result = await e3.reportLocation(update, { onStored });
    if (!result.accepted) {
      if (result.reason === 'STALE') return res.json({ accepted: false, reason: 'STALE' });
      throw fail(result);
    }
    const trip_status = result.after.status;
    notifier.publishTrip(trip.trip_id, 'trip.location.updated', {
      stop_id: update.stop_id, event: update.event, reported_at: update.reported_at,
      seq_no: update.seq_no, delay_min: result.delay_min, trip_status,
    });
    if (result.after.changed) notifier.publishTrip(trip.trip_id, 'trip.status.changed', { status: trip_status, delay_min: result.delay_min });
    res.json({ accepted: true, delay_min: result.delay_min, trip_status });
  });

  // feedback: live feedback from the conductor (FR-12). Stored by E2 via
  // E3's queue; DELAY / BREAKDOWN open a disruption event for the operator;
  // a breakdown also puts a running trip into BREAKDOWN (D14).
  r.post('/:trip_id/feedback', requireRole('CONDUCTOR'), async (req, res) => {
    const trip = await loadTrip(req);
    requireAssignedConductor(req.user, trip);
    requireActive(trip);
    const body = req.body ?? {};
    const type = v.oneOf(body.type, 'type', FEEDBACK_TYPES);
    const result = await e3.reportFeedback({
      trip_id: trip.trip_id,
      conductor_id: req.user.conductor_id,
      type,
      remark: v.text(body.remark, 'remark', { max: 500, required: false }),
      client_request_id: v.text(body.client_request_id, 'client_request_id', { max: 64 }),
    });
    if (!result.ok) throw fail(result);

    if (!result.duplicate) {
      if (type === 'BREAKDOWN' && nextState(trip.status, 'BREAKDOWN')) {
        const saved = await e3.updateTripState(trip.trip_id, { from: statesAllowing('BREAKDOWN'), status: 'BREAKDOWN' });
        if (saved.ok) notifier.publishTrip(trip.trip_id, 'trip.status.changed', { status: 'BREAKDOWN', delay_min: saved.delay_min });
      }
      notifier.publish('operator', 'feedback.alert', {
        feedback_id: result.feedback_id, trip_id: trip.trip_id, type, remark: body.remark ?? null,
        conductor_id: req.user.conductor_id, conductor_name: req.user.name,
        event_id: result.event?.ok ? result.event.event_id : null,
      });
    }
    res.status(202).json({
      feedback_id: result.feedback_id,
      event_id: result.event?.ok ? result.event.event_id : null,
      duplicate: result.duplicate,
    });
  });

  // cancel: operator cancels a SCHEDULED, RUNNING, DELAYED or BREAKDOWN trip
  // (D14); its confirmed bookings are cancelled in the same transaction.
  r.post('/:trip_id/cancel', requireRole('OPERATOR'), async (req, res) => {
    const trip = await loadTrip(req);
    if (!nextState(trip.status, 'CANCEL')) throw new ApiError(409, 'INVALID_TRIP_STATE', `Trip is ${trip.status}`);
    const saved = await e3.updateTripState(trip.trip_id, { from: statesAllowing('CANCEL'), status: 'CANCELLED' });
    if (!saved.ok) throw fail(saved);
    notifier.publishTrip(trip.trip_id, 'trip.status.changed', { status: 'CANCELLED', delay_min: saved.delay_min });
    res.json({ trip_id: trip.trip_id, status: 'CANCELLED', bookings_cancelled: saved.bookings_changed });
  });

  return r;
}
