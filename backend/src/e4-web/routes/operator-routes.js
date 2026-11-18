// operator-routes.js (E4): control-room operator (FR-13, handbook 4.20
// "Operator: dashboard, approve disruptions, view all trips, manage master
// data and conductor-trip assignment"). Every route here is OPERATOR only.
//   GET   /api/operator/dashboard?date=
//   GET   /api/disruptions?status=PENDING,IN_PROGRESS
//   POST  /api/disruptions                   { trip_id, type, delay_min? }
//   POST  /api/disruptions/{event_id}/approve  -> 202 (handbook 4.19)
//   POST  /api/disruptions/{event_id}/dismiss
//   GET   /api/operator/feedback?ack_status=PENDING
//   POST  /api/feedback/{feedback_id}/ack
//   GET   /api/operator/trips?date=   POST /api/operator/trips   PATCH /api/operator/trips/{id}
//   GET / POST / PATCH /api/operator/{buses|drivers|platforms|stops}[/{id}]
//   GET / POST / PATCH /api/operator/routes[/{id}]
//   GET / POST / PATCH /api/operator/conductors[/{id}]

import { Router } from 'express';
import * as e2 from '../../e2-database/index.js';
import { ApiError, fail } from '../errors.js';
import { requireRole } from '../auth.js';
import { nextState } from '../trip-state.js';
import { hashPassword } from '../passwords.js';
import * as v from '../validate.js';

const EVENT_STATUSES = ['PENDING', 'IN_PROGRESS', 'RESOLVED', 'NO_FEASIBLE', 'DISMISSED'];

// Field checks for each simple master-data table (create: all required
// except those with a default; update: any subset).
const MASTER_FIELDS = {
  buses: {
    registration_no: (x) => v.text(x, 'registration_no', { max: 20 }),
    bus_type: (x) => v.text(x, 'bus_type', { max: 30 }),
    capacity: (x) => v.int(x, 'capacity', { min: 1, max: 200 }),
    status: (x) => v.oneOf(x, 'status', ['ACTIVE', 'BREAKDOWN', 'MAINTENANCE']),
  },
  drivers: {
    name: (x) => v.text(x, 'name', { max: 100 }),
    employee_no: (x) => v.text(x, 'employee_no', { max: 20 }),
    status: (x) => v.oneOf(x, 'status', ['ACTIVE', 'ON_LEAVE', 'INACTIVE']),
  },
  platforms: {
    platform_code: (x) => v.text(x, 'platform_code', { max: 10 }),
    status: (x) => v.oneOf(x, 'status', ['ACTIVE', 'CLOSED']),
  },
  stops: {
    name: (x) => v.text(x, 'name', { max: 100 }),
    city: (x) => v.text(x, 'city', { max: 100 }),
  },
};
const OPTIONAL_ON_CREATE = new Set(['bus_type', 'status']);

// masterData: checks the fields present in `body` for `table`. On create,
// required fields must be there.
function masterData(table, body = {}, { creating }) {
  const out = {};
  for (const [field, check] of Object.entries(MASTER_FIELDS[table])) {
    if (body[field] !== undefined) out[field] = check(body[field]);
    else if (creating && !OPTIONAL_ON_CREATE.has(field)) check(undefined);
  }
  return out;
}

// tripChange: the trip fields an operator may edit (assignment and times).
function tripChange(body = {}) {
  const c = {};
  for (const f of ['bus_id', 'driver_id']) if (body[f] !== undefined) c[f] = v.id(body[f], f);
  for (const f of ['conductor_id', 'platform_id']) if (body[f] !== undefined) c[f] = v.optionalId(body[f], f);
  for (const f of ['sched_dep', 'sched_arr']) if (body[f] !== undefined) c[f] = v.time(body[f], f);
  return c;
}

// routeBody: route fields; `stops` is [{ stop_id, sched_offset_min }].
function routeBody(body = {}, { creating }) {
  const need = (x, f, check) => (x === undefined && !creating ? undefined : check(x, f));
  const out = {
    name: need(body.name, 'name', (x, f) => v.text(x, f, { max: 100 })),
    source_stop_id: need(body.source_stop_id, 'source_stop_id', v.id),
    destination_stop_id: need(body.destination_stop_id, 'destination_stop_id', v.id),
    distance_km: body.distance_km === undefined ? undefined : v.number(body.distance_km, 'distance_km', { min: 0.1 }),
    base_fare: need(body.base_fare, 'base_fare', (x, f) => v.number(x, f, { min: 0 })),
  };
  if (body.stops !== undefined || creating) {
    if (!Array.isArray(body.stops)) throw new ApiError(400, 'INVALID_VALUE', 'stops must be a list', { field: 'stops' });
    out.stops = body.stops.map((s, i) => ({
      stop_id: v.id(s?.stop_id, `stops[${i}].stop_id`),
      sched_offset_min: v.int(s?.sched_offset_min, `stops[${i}].sched_offset_min`, { min: 0, max: 24 * 60 }),
    }));
  }
  return out;
}

// operatorRoutes: builds the router mounted at /api.
export function operatorRoutes({ e3, notifier }) {
  const r = Router();
  const op = requireRole('OPERATOR');

  // afterDecision: what happens when E1 / E3 / E2 have finished an approved
  // event: the broken-down trip runs again (state REPLACED), every changed
  // trip's watchers get schedule.changed, and the operator gets the outcome.
  async function afterDecision(approved, outcome) {
    if (outcome.status === 'RESOLVED') {
      if (approved.type === 'BREAKDOWN') {
        const trip = await e2.getTrip(approved.trip_id);
        const status = nextState(trip.status, 'REPLACED', { delay_min: trip.delay_min });
        if (status) {
          const saved = await e3.updateTripState(trip.trip_id, { from: ['BREAKDOWN'], status });
          if (saved.ok) notifier.publishTrip(trip.trip_id, 'trip.status.changed', { status, delay_min: saved.delay_min });
        }
      }
      for (const change of outcome.changes ?? []) {
        notifier.publishTrip(change.trip_id, 'schedule.changed', { event_id: approved.event_id, ...change });
      }
    }
    notifier.publish('operator', 'disruption.updated', {
      event_id: approved.event_id, trip_id: approved.trip_id, status: outcome.status,
      affected_trips: outcome.affected_trips ?? [], reason: outcome.reason ?? null,
    });
  }

  // dashboard (S4 contract: { active_trips, disruptions, pending_approvals }),
  // plus every trip of the day, counts per status and unread feedback.
  r.get('/operator/dashboard', op, async (req, res) => {
    const date = v.date(req.query.date, 'date') ?? e2.today();
    const d = await e2.getDashboard({ date });
    res.json({
      date,
      active_trips: d.trips.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)),
      disruptions: d.open_events,
      pending_approvals: d.open_events.filter((e) => e.status === 'PENDING'),
      pending_feedback: d.pending_feedback,
      counts: d.counts,
      trips: d.trips,
    });
  });

  // disruptions list, optionally filtered: ?status=PENDING,IN_PROGRESS
  r.get('/disruptions', op, async (req, res) => {
    const statuses = req.query.status ? String(req.query.status).split(',').map((s) => v.oneOf(s, 'status', EVENT_STATUSES)) : null;
    res.json(await e2.listDisruptions({ statuses }));
  });

  // raise: the operator reports a delay or breakdown directly.
  r.post('/disruptions', op, async (req, res) => {
    const body = req.body ?? {};
    const result = await e3.raiseDisruption({
      trip_id: v.id(body.trip_id, 'trip_id'),
      type: v.oneOf(body.type, 'type', ['DELAY', 'BREAKDOWN']),
      delay_min: body.delay_min === undefined || body.delay_min === null ? null : v.int(body.delay_min, 'delay_min', { min: 0, max: 24 * 60 }),
    });
    if (!result.ok) throw fail(result);
    notifier.publish('operator', 'disruption.updated', { event_id: result.event_id, trip_id: body.trip_id, status: result.status });
    res.status(result.merged ? 200 : 201).json({ event_id: result.event_id, status: result.status, merged: result.merged });
  });

  // approve (handbook 4.19): 202 { event_id, status: IN_PROGRESS } at once;
  // the event is queued in E3 by EDF deadline (D12) and solved by E1; the
  // outcome arrives over WebSocket (schedule.changed / disruption.updated).
  r.post('/disruptions/:event_id/approve', op, async (req, res) => {
    const event_id = v.id(req.params.event_id, 'event_id');
    const approved = await e3.approveDisruption(event_id, {
      deadline: (event) => e2.getNextAffectedDeparture(event.trip_id),
    });
    if (!approved.ok) throw fail(approved);
    approved.done
      .then((outcome) => afterDecision(approved, outcome))
      .catch((err) => console.error(`After approving event ${event_id}:`, err));
    notifier.publish('operator', 'disruption.updated', { event_id, trip_id: approved.trip_id, status: 'IN_PROGRESS' });
    res.status(202).json({ event_id, status: 'IN_PROGRESS' });
  });

  // dismiss: "Not approved: event dismissed" (handbook 4.17).
  r.post('/disruptions/:event_id/dismiss', op, async (req, res) => {
    const event_id = v.id(req.params.event_id, 'event_id');
    const result = await e3.dismissDisruption(event_id);
    if (!result.ok) throw fail(result);
    notifier.publish('operator', 'disruption.updated', { event_id, trip_id: result.trip_id, status: 'DISMISSED' });
    res.json({ event_id, status: 'DISMISSED' });
  });

  // feedback list for the alerts panel, and "mark as read".
  r.get('/operator/feedback', op, async (req, res) => {
    const ack_status = req.query.ack_status ? v.oneOf(req.query.ack_status, 'ack_status', ['PENDING', 'ACKNOWLEDGED']) : null;
    res.json(await e2.listFeedback({ ack_status }));
  });

  r.post('/feedback/:feedback_id/ack', op, async (req, res) => {
    const result = await e2.acknowledgeFeedback(v.id(req.params.feedback_id, 'feedback_id'));
    if (!result.ok) throw fail(result);
    res.json({ feedback_id: result.feedback_id, ack_status: result.ack_status });
  });

  // trips of a day (all of them, for the timetable view).
  r.get('/operator/trips', op, async (req, res) => {
    res.json(await e2.listTrips({ date: v.date(req.query.date, 'date') ?? e2.today() }));
  });

  // new trip: E3 locks its bus / driver / platform, E2 checks overlaps.
  r.post('/operator/trips', op, async (req, res) => {
    const body = req.body ?? {};
    const trip = {
      route_id: v.id(body.route_id, 'route_id'),
      bus_id: v.id(body.bus_id, 'bus_id'),
      driver_id: v.id(body.driver_id, 'driver_id'),
      conductor_id: v.optionalId(body.conductor_id, 'conductor_id'),
      platform_id: v.optionalId(body.platform_id, 'platform_id'),
      sched_dep: v.time(body.sched_dep, 'sched_dep'),
      sched_arr: v.time(body.sched_arr, 'sched_arr'),
    };
    const result = await e3.createTrip(trip);
    if (!result.ok) throw fail(result);
    notifier.publish('operator', 'schedule.changed', { trip_id: result.trip_id, created: true });
    res.status(201).json({ trip_id: result.trip_id });
  });

  // edit a trip: assign conductor (handbook 4.20), change bus / driver /
  // platform / times. Goes through the same lock + commit_schedule checks
  // as a reschedule, so it can never create a clash.
  r.patch('/operator/trips/:trip_id', op, async (req, res) => {
    const trip_id = v.id(req.params.trip_id, 'trip_id');
    const trip = await e2.getTrip(trip_id);
    if (!trip) throw new ApiError(404, 'TRIP_NOT_FOUND', 'No such trip');
    if (['COMPLETED', 'CANCELLED'].includes(trip.status)) throw new ApiError(409, 'INVALID_TRIP_STATE', `Trip is ${trip.status}`);
    const change = tripChange(req.body);
    if (Object.keys(change).length === 0) throw new ApiError(400, 'NO_CHANGES', 'Nothing to change');
    const result = await e3.editTrip({ trip_id, ...change });
    if (result.status !== 'COMMITTED') throw fail(result);
    notifier.publishTrip(trip_id, 'schedule.changed', { trip_id, ...change });
    res.json(await e2.getTripDetail(trip_id));
  });

  // routes with their stops.
  r.get('/operator/routes', op, async (req, res) => res.json(await e2.listRoutes()));

  r.post('/operator/routes', op, async (req, res) => {
    const result = await e2.saveRoute(null, routeBody(req.body, { creating: true }));
    if (!result.ok) throw fail(result);
    res.status(201).json({ route_id: result.route_id });
  });

  r.patch('/operator/routes/:route_id', op, async (req, res) => {
    const route_id = v.id(req.params.route_id, 'route_id');
    const body = routeBody(req.body, { creating: false });
    if (body.stops) {
      // the stop list is checked against the route's ends, so take the
      // current ends when the request does not change them
      const current = (await e2.listRoutes()).find((x) => x.route_id === route_id);
      if (!current) throw new ApiError(404, 'NOT_FOUND', 'No such route');
      body.source_stop_id ??= current.source_stop_id;
      body.destination_stop_id ??= current.destination_stop_id;
    }
    const result = await e2.saveRoute(route_id, body);
    if (!result.ok) throw fail(result);
    res.json({ route_id });
  });

  // conductors: list, create a conductor login, activate / deactivate.
  r.get('/operator/conductors', op, async (req, res) => res.json(await e2.listConductors()));

  r.post('/operator/conductors', op, async (req, res) => {
    const body = req.body ?? {};
    const password = v.text(body.password, 'password', { max: 200 });
    if (password.length < 8) throw new ApiError(400, 'INVALID_VALUE', 'password must have at least 8 characters', { field: 'password' });
    const created = await e2.createUser({
      name: v.text(body.name, 'name', { max: 100 }),
      email: v.email(body.email),
      role: 'CONDUCTOR',
      password_hash: await hashPassword(password),
    });
    if (!created.ok) throw fail(created);
    res.status(201).json({ user_id: created.user.user_id, conductor_id: created.user.conductor_id });
  });

  r.patch('/operator/conductors/:conductor_id', op, async (req, res) => {
    const result = await e2.setConductorStatus(
      v.id(req.params.conductor_id, 'conductor_id'),
      v.oneOf(req.body?.status, 'status', ['ACTIVE', 'INACTIVE']),
    );
    if (!result.ok) throw fail(result);
    res.json({ conductor_id: result.conductor_id, status: result.status });
  });

  // simple master data: buses, drivers, platforms, stops.
  const tableParam = (req) => {
    const table = req.params.table;
    if (!MASTER_FIELDS[table]) throw new ApiError(404, 'NOT_FOUND', `Unknown list ${table}`);
    return table;
  };

  r.get('/operator/:table', op, async (req, res) => res.json(await e2.listRows(tableParam(req))));

  r.post('/operator/:table', op, async (req, res) => {
    const table = tableParam(req);
    const result = await e2.createRow(table, masterData(table, req.body, { creating: true }));
    if (!result.ok) throw fail(result);
    res.status(201).json(result.row);
  });

  r.patch('/operator/:table/:id', op, async (req, res) => {
    const table = tableParam(req);
    const data = masterData(table, req.body, { creating: false });
    if (Object.keys(data).length === 0) throw new ApiError(400, 'NO_CHANGES', 'Nothing to change');
    const result = await e2.updateRow(table, v.id(req.params.id, 'id'), data);
    if (!result.ok) throw fail(result);
    res.json(result.row);
  });

  return r;
}
