// E4 API tests against the PostgreSQL test database (handbook 4.20: "API
// tests for valid/invalid/unauthorised calls and WebSocket delivery within
// 2 seconds"). Each test gets a freshly seeded database and a fresh server.
// Seed: trip 1 (route 1, 08:00 IST, bus 1, conductor 1 = conductor1@bus.local),
// trip 3 (conductor 2). Every seed account's password is "password123".

import { describe, test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, checkConnection, closePool, resetDatabase } from '../src/e2-database/index.js';
import { startServer, call, login, waitFor, openSocket } from './helpers/api-server.js';

const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';
after(closePool);

const at = (hhmm) => `2026-11-20T${hhmm}:00+05:30`;
let srv;
let tokens;

// checkIn: body of a check-in on route 1.
const checkIn = (stop_id, hhmm, seq_no, event = 'DEPARTED') => ({ stop_id, event, reported_at: at(hhmm), seq_no });
// trip: a row of the trips table.
const tripRow = async (id) => (await pool.query('SELECT * FROM trips WHERE trip_id = $1', [id])).rows[0];

describe('E4 API', { skip }, () => {
  beforeEach(async () => {
    await resetDatabase(pool);
    srv = await startServer();
    tokens = {
      operator: await login(srv, 'operator@bus.local'),
      conductor1: await login(srv, 'conductor1@bus.local'),
      conductor2: await login(srv, 'conductor2@bus.local'),
      anil: await login(srv, 'anil@example.com'),
      kiran: await login(srv, 'kiran@example.com'),
    };
  });
  afterEach(async () => {
    await srv.close();
  });

  describe('login and accounts', () => {
    test('login returns a token and the user; /me reads it back', async () => {
      const r = await call(srv, 'POST', '/api/auth/login', { body: { email: 'Conductor1@bus.local', password: 'password123' } });
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.user, { user_id: 2, name: 'Ravi Patil', email: 'conductor1@bus.local', role: 'CONDUCTOR', conductor_id: 1 });
      const me = await call(srv, 'GET', '/api/auth/me', { token: r.body.token });
      assert.equal(me.body.user.role, 'CONDUCTOR');
    });

    test('wrong password and unknown email get the same 401', async () => {
      const a = await call(srv, 'POST', '/api/auth/login', { body: { email: 'anil@example.com', password: 'nope-nope' } });
      const b = await call(srv, 'POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'nope-nope' } });
      assert.deepEqual([a.status, a.body.error], [401, 'INVALID_CREDENTIALS']);
      assert.deepEqual(b.body, a.body);
    });

    test('no token or a bad token -> 401', async () => {
      assert.equal((await call(srv, 'GET', '/api/auth/me')).status, 401);
      assert.equal((await call(srv, 'GET', '/api/auth/me', { token: 'x.y.z' })).status, 401);
    });

    test('passenger sign-up; same email again -> 409; short password -> 400', async () => {
      const r = await call(srv, 'POST', '/api/auth/register', { body: { name: 'New Rider', email: 'new@example.com', password: 'longenough' } });
      assert.deepEqual([r.status, r.body.user.role], [201, 'PASSENGER']);
      const again = await call(srv, 'POST', '/api/auth/register', { body: { name: 'X', email: 'NEW@example.com', password: 'longenough' } });
      assert.deepEqual([again.status, again.body.error], [409, 'EMAIL_TAKEN']);
      const short = await call(srv, 'POST', '/api/auth/register', { body: { name: 'X', email: 'y@example.com', password: 'short' } });
      assert.equal(short.status, 400);
    });
  });

  describe('role-based access (NFR-05)', () => {
    test('each role is refused what it may not do', async () => {
      const cases = [
        ['POST', '/api/trips/1/feedback', tokens.anil, { type: 'BREAKDOWN', client_request_id: 'p1' }, 403],
        ['POST', '/api/disruptions/1/approve', tokens.anil, undefined, 403],
        ['POST', '/api/disruptions/1/approve', tokens.conductor1, undefined, 403],
        ['GET', '/api/operator/dashboard', tokens.anil, undefined, 403],
        ['GET', '/api/operator/dashboard', tokens.conductor1, undefined, 403],
        ['GET', '/api/bookings/mine', tokens.operator, undefined, 403],
        ['POST', '/api/trips/1/bookings', tokens.operator, { seat_no: 9, client_request_id: 'o1' }, 403],
        ['POST', '/api/trips/1/location', tokens.conductor2, checkIn(2, '08:10', 1), 403], // not their trip
        ['POST', '/api/trips/1/bookings', tokens.conductor2, { seat_no: 9, client_request_id: 'c2' }, 403],
        ['GET', '/api/operator/dashboard', undefined, undefined, 401],
        ['POST', '/api/trips/1/bookings', undefined, { seat_no: 9, client_request_id: 'n1' }, 401],
      ];
      for (const [method, path, token, body, status] of cases) {
        const r = await call(srv, method, path, { token, body });
        assert.equal(r.status, status, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
      }
    });

    test('unknown API path -> 404 JSON; broken JSON -> 400', async () => {
      assert.equal((await call(srv, 'GET', '/api/nothing-here')).body.error, 'NOT_FOUND');
      const res = await fetch(`${srv.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
      assert.equal(res.status, 400);
    });
  });

  describe('search, seats, status', () => {
    test('search Hubballi CBT -> Dharwad CBT on 20 Nov finds route-1 trips with free seats', async () => {
      const r = await call(srv, 'GET', '/api/routes?from=1&to=5&date=2026-11-20');
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.map((t) => t.trip_id), [1, 3, 5]);
      assert.equal(r.body[0].available_seats, 38);
      assert.ok(r.body[0].dep && r.body[0].arr);
      assert.deepEqual((await call(srv, 'GET', '/api/routes?from=5&to=1&date=2026-11-20')).body.map((t) => t.trip_id), [2, 6]);
      assert.equal((await call(srv, 'GET', '/api/routes?from=x&to=1')).status, 400);
    });

    test('stops list is public', async () => {
      const r = await call(srv, 'GET', '/api/stops');
      assert.equal(r.body.length, 7);
    });

    test('seat map lists every seat as FREE or BOOKED', async () => {
      const r = await call(srv, 'GET', '/api/trips/1/seats', { token: tokens.anil });
      assert.equal(r.body.length, 40);
      assert.deepEqual(r.body.slice(0, 3), [{ seat_no: 1, status: 'BOOKED' }, { seat_no: 2, status: 'BOOKED' }, { seat_no: 3, status: 'FREE' }]);
      assert.equal((await call(srv, 'GET', '/api/trips/99/seats', { token: tokens.anil })).status, 404);
    });

    test('status (polling fallback) has the timetable of stops', async () => {
      const r = await call(srv, 'GET', '/api/trips/1/status', { token: tokens.anil });
      assert.deepEqual([r.body.status, r.body.stops.length, r.body.seats_available, r.body.last_location], ['SCHEDULED', 5, 38, null]);
    });
  });

  describe('bookings', () => {
    test('passenger books online; same seat again -> 409 SEAT_TAKEN; resend -> same booking', async () => {
      const body = { seat_no: 10, client_request_id: 'anil-10' };
      const a = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.anil, body });
      assert.equal(a.status, 201);
      assert.equal(a.body.status, 'CONFIRMED');
      const resend = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.anil, body });
      assert.deepEqual([resend.status, resend.body.booking_id], [200, a.body.booking_id]);
      const b = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.kiran, body: { seat_no: 10, client_request_id: 'kiran-10' } });
      assert.deepEqual([b.status, b.body.error], [409, 'SEAT_TAKEN']);
    });

    test('conductor sells an on-spot ticket on their trip; passenger may not use ON_SPOT', async () => {
      const c = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.conductor1, body: { seat_no: 11, client_request_id: 'walk-1' } });
      assert.equal(c.status, 201);
      const row = await pool.query('SELECT channel, conductor_id, passenger_name FROM bookings WHERE booking_id = $1', [c.body.booking_id]);
      assert.deepEqual(row.rows[0], { channel: 'ON_SPOT', conductor_id: 1, passenger_name: 'Walk-in passenger' });
      const p = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.anil, body: { seat_no: 12, channel: 'ON_SPOT', client_request_id: 'x' } });
      assert.equal(p.status, 403);
    });

    test('bad seat -> 422 INVALID_SEAT; missing fields -> 400', async () => {
      const r = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.anil, body: { seat_no: 41, client_request_id: 'x41' } });
      assert.deepEqual([r.status, r.body.error], [422, 'INVALID_SEAT']);
      const m = await call(srv, 'POST', '/api/trips/1/bookings', { token: tokens.anil, body: { seat_no: 5 } });
      assert.deepEqual([m.status, m.body.field], [400, 'client_request_id']);
    });

    test('20 simultaneous online + on-spot requests for one seat over HTTP: exactly one 201', async () => {
      const requests = Array.from({ length: 20 }, (_, i) => call(srv, 'POST', '/api/trips/1/bookings', {
        token: i % 2 ? tokens.anil : tokens.conductor1,
        body: { seat_no: 30, client_request_id: `race-${i}` },
      }));
      const statuses = (await Promise.all(requests)).map((r) => r.status);
      assert.equal(statuses.filter((s) => s === 201).length, 1);
      assert.equal(statuses.filter((s) => s === 409).length, 19);
    });

    test('my bookings; cancel own (seat freed); cannot cancel someone else\'s; operator can', async () => {
      const mine = await call(srv, 'GET', '/api/bookings/mine', { token: tokens.anil });
      assert.deepEqual(mine.body.map((b) => b.booking_id), [1]);
      assert.equal((await call(srv, 'POST', '/api/bookings/1/cancel', { token: tokens.kiran })).status, 403);
      assert.equal((await call(srv, 'POST', '/api/bookings/1/cancel', { token: tokens.anil })).status, 200);
      assert.equal((await call(srv, 'POST', '/api/bookings/1/cancel', { token: tokens.anil })).body.error, 'BOOKING_NOT_ACTIVE');
      assert.equal((await call(srv, 'POST', '/api/bookings/2/cancel', { token: tokens.operator })).status, 200);
      const seats = await call(srv, 'GET', '/api/trips/1/seats', { token: tokens.anil });
      assert.equal(seats.body[0].status, 'FREE');
    });
  });

  describe('conductor check-in and trip states', () => {
    test('check-ins move the trip SCHEDULED -> DELAYED -> RUNNING -> COMPLETED (D4)', async () => {
      const post = (body) => call(srv, 'POST', '/api/trips/1/location', { token: tokens.conductor1, body });
      const a = await post(checkIn(2, '08:16', 1)); // due 08:10 -> 6 min late
      assert.deepEqual(a.body, { accepted: true, delay_min: 6, trip_status: 'DELAYED' });
      const b = await post(checkIn(3, '08:20', 2)); // due 08:18 -> 2 min late
      assert.deepEqual(b.body, { accepted: true, delay_min: 2, trip_status: 'RUNNING' });
      const c = await post(checkIn(5, '08:47', 3, 'ARRIVED'));
      assert.deepEqual(c.body, { accepted: true, delay_min: 2, trip_status: 'COMPLETED' });
      const bookings = await pool.query("SELECT DISTINCT status FROM bookings WHERE trip_id = 1 AND status <> 'CANCELLED'");
      assert.deepEqual(bookings.rows, [{ status: 'COMPLETED' }]);
      assert.equal((await post(checkIn(5, '08:50', 4))).body.error, 'TRIP_NOT_ACTIVE');
    });

    test('resent old check-in -> 200 STALE; backward or off-route stop -> 422 INVALID_STOP', async () => {
      const post = (body) => call(srv, 'POST', '/api/trips/1/location', { token: tokens.conductor1, body });
      await post(checkIn(3, '08:18', 2));
      assert.deepEqual((await post(checkIn(2, '08:10', 1))).body, { accepted: false, reason: 'STALE' });
      const back = await post(checkIn(2, '08:25', 3));
      assert.deepEqual([back.status, back.body.error], [422, 'INVALID_STOP']);
      const off = await post(checkIn(7, '08:25', 3));
      assert.deepEqual([off.status, off.body.error], [422, 'INVALID_STOP']);
      assert.equal((await post({ stop_id: 4, event: 'PASSED', reported_at: at('08:30'), seq_no: 3 })).status, 400);
    });

    test('conductor sees only their own trips', async () => {
      const r = await call(srv, 'GET', '/api/conductor/trips?date=2026-11-20', { token: tokens.conductor1 });
      assert.deepEqual(r.body.map((t) => t.trip_id), [1, 2, 5]);
    });
  });

  describe('breakdown end to end (handbook sequence 1)', () => {
    test('feedback -> BREAKDOWN -> operator approves -> replacement bus -> RUNNING, all pushed live', async () => {
      const opSocket = await openSocket(srv, '/ws/operator/dashboard', tokens.operator);
      const tripSocket = await openSocket(srv, '/ws/trip/1', tokens.anil);
      await call(srv, 'POST', '/api/trips/1/location', { token: tokens.conductor1, body: checkIn(2, '08:10', 1) });
      assert.equal((await tripRow(1)).status, 'RUNNING');

      const fb = await call(srv, 'POST', '/api/trips/1/feedback', {
        token: tokens.conductor1, body: { type: 'BREAKDOWN', remark: 'Engine failure', client_request_id: 'bd-1' },
      });
      assert.equal(fb.status, 202);
      assert.ok(fb.body.feedback_id && fb.body.event_id);
      assert.equal((await tripRow(1)).status, 'BREAKDOWN');
      const alert = await opSocket.next((m) => m.event === 'feedback.alert');
      assert.deepEqual([alert.trip_id, alert.payload.type], [1, 'BREAKDOWN']);

      const resend = await call(srv, 'POST', '/api/trips/1/feedback', {
        token: tokens.conductor1, body: { type: 'BREAKDOWN', remark: 'Engine failure', client_request_id: 'bd-1' },
      });
      assert.deepEqual([resend.body.feedback_id, resend.body.duplicate], [fb.body.feedback_id, true]);

      const dash = await call(srv, 'GET', '/api/operator/dashboard?date=2026-11-20', { token: tokens.operator });
      assert.deepEqual(dash.body.pending_approvals.map((e) => e.event_id), [fb.body.event_id]);

      const resolved = waitFor(srv.notifier, 'operator', (m) => m.event === 'disruption.updated' && m.payload.status === 'RESOLVED');
      const ap = await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tokens.operator });
      assert.deepEqual([ap.status, ap.body], [202, { event_id: fb.body.event_id, status: 'IN_PROGRESS' }]);
      await resolved;

      const t1 = await tripRow(1);
      assert.deepEqual([t1.bus_id, t1.status], [4, 'RUNNING']);
      const changed = await tripSocket.next((m) => m.event === 'schedule.changed');
      assert.equal(changed.payload.bus_id, 4);
      await tripSocket.next((m) => m.event === 'trip.status.changed' && m.payload.status === 'RUNNING');
      assert.equal((await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tokens.operator })).status, 409);
      opSocket.ws.close();
      tripSocket.ws.close();
    });

    test('operator raises a 30-min delay; approval pushes later trips back', async () => {
      const ev = await call(srv, 'POST', '/api/disruptions', { token: tokens.operator, body: { trip_id: 1, type: 'DELAY', delay_min: 30 } });
      assert.equal(ev.status, 201);
      const done = waitFor(srv.notifier, 'operator', (m) => m.event === 'disruption.updated' && m.payload.status === 'RESOLVED');
      await call(srv, 'POST', `/api/disruptions/${ev.body.event_id}/approve`, { token: tokens.operator });
      assert.deepEqual((await done).payload.affected_trips, [1, 2, 5]);
      assert.equal((await tripRow(2)).sched_dep.getTime(), Date.parse(at('09:25')));
    });

    test('dismiss an event; dismissing twice -> 409', async () => {
      const ev = await call(srv, 'POST', '/api/disruptions', { token: tokens.operator, body: { trip_id: 3, type: 'DELAY', delay_min: 10 } });
      assert.equal((await call(srv, 'POST', `/api/disruptions/${ev.body.event_id}/dismiss`, { token: tokens.operator })).status, 200);
      assert.equal((await call(srv, 'POST', `/api/disruptions/${ev.body.event_id}/dismiss`, { token: tokens.operator })).status, 409);
      const list = await call(srv, 'GET', '/api/disruptions?status=DISMISSED', { token: tokens.operator });
      assert.deepEqual(list.body.map((e) => e.event_id), [ev.body.event_id]);
    });
  });

  describe('operator', () => {
    test('cancel a trip cancels its bookings; cancelling again -> 409', async () => {
      const r = await call(srv, 'POST', '/api/trips/1/cancel', { token: tokens.operator });
      assert.deepEqual(r.body, { trip_id: 1, status: 'CANCELLED', bookings_cancelled: 2 });
      assert.equal((await call(srv, 'POST', '/api/trips/1/cancel', { token: tokens.operator })).status, 409);
    });

    test('dashboard has the S4 fields', async () => {
      const r = await call(srv, 'GET', '/api/operator/dashboard?date=2026-11-20', { token: tokens.operator });
      assert.equal(r.status, 200);
      for (const k of ['active_trips', 'disruptions', 'pending_approvals', 'pending_feedback', 'counts', 'trips']) assert.ok(k in r.body, k);
      assert.equal(r.body.active_trips.length, 6);
    });

    test('feedback list and acknowledge', async () => {
      await call(srv, 'POST', '/api/trips/1/feedback', { token: tokens.conductor1, body: { type: 'OVERCROWDED', client_request_id: 'oc-1' } });
      const list = await call(srv, 'GET', '/api/operator/feedback?ack_status=PENDING', { token: tokens.operator });
      assert.equal(list.body.length, 1);
      const ack = await call(srv, 'POST', `/api/feedback/${list.body[0].feedback_id}/ack`, { token: tokens.operator });
      assert.equal(ack.body.ack_status, 'ACKNOWLEDGED');
    });

    test('master data: add and edit a bus; duplicate registration -> 409; bad field -> 400', async () => {
      const add = await call(srv, 'POST', '/api/operator/buses', { token: tokens.operator, body: { registration_no: 'KA-25-F-2001', capacity: 45 } });
      assert.deepEqual([add.status, add.body.status, add.body.bus_type], [201, 'ACTIVE', 'ORDINARY']);
      const dup = await call(srv, 'POST', '/api/operator/buses', { token: tokens.operator, body: { registration_no: 'KA-25-F-2001', capacity: 45 } });
      assert.equal(dup.status, 409);
      const edit = await call(srv, 'PATCH', `/api/operator/buses/${add.body.bus_id}`, { token: tokens.operator, body: { status: 'MAINTENANCE' } });
      assert.equal(edit.body.status, 'MAINTENANCE');
      assert.equal((await call(srv, 'POST', '/api/operator/buses', { token: tokens.operator, body: { registration_no: 'X', capacity: 0 } })).status, 400);
      assert.equal((await call(srv, 'GET', '/api/operator/rockets', { token: tokens.operator })).status, 404);
    });

    test('routes: create with stops; stops out of order -> 400', async () => {
      const body = { name: 'R4 Test', source_stop_id: 1, destination_stop_id: 3, base_fare: 15,
        stops: [{ stop_id: 1, sched_offset_min: 0 }, { stop_id: 2, sched_offset_min: 10 }, { stop_id: 3, sched_offset_min: 20 }] };
      const r = await call(srv, 'POST', '/api/operator/routes', { token: tokens.operator, body });
      assert.equal(r.status, 201);
      const routes = await call(srv, 'GET', '/api/operator/routes', { token: tokens.operator });
      assert.equal(routes.body.find((x) => x.route_id === r.body.route_id).stops.length, 3);
      const bad = await call(srv, 'POST', '/api/operator/routes', { token: tokens.operator, body: { ...body, name: 'R5', stops: [body.stops[0], body.stops[2], body.stops[1]] } });
      assert.equal(bad.status, 400);
    });

    test('trips: create; clash with a busy bus -> 409; assign a conductor', async () => {
      const ok = await call(srv, 'POST', '/api/operator/trips', { token: tokens.operator,
        body: { route_id: 3, bus_id: 4, driver_id: 4, sched_dep: at('12:00'), sched_arr: at('12:45') } });
      assert.equal(ok.status, 201);
      const clash = await call(srv, 'POST', '/api/operator/trips', { token: tokens.operator,
        body: { route_id: 3, bus_id: 1, driver_id: 4, sched_dep: at('08:10'), sched_arr: at('08:40') } });
      assert.deepEqual([clash.status, clash.body.error], [409, 'RESOURCE_OVERLAP']);
      const assign = await call(srv, 'PATCH', '/api/operator/trips/4', { token: tokens.operator, body: { conductor_id: 2 } });
      assert.deepEqual([assign.status, assign.body.conductor_id], [200, 2]);
      const busy = await call(srv, 'PATCH', '/api/operator/trips/1', { token: tokens.operator, body: { bus_id: 2 } });
      assert.deepEqual([busy.status, busy.body.error], [409, 'RESOURCE_OVERLAP']);
    });

    test('operator creates a conductor login that works; deactivated conductor cannot log in', async () => {
      const c = await call(srv, 'POST', '/api/operator/conductors', { token: tokens.operator,
        body: { name: 'New Conductor', email: 'conductor3@bus.local', password: 'password123' } });
      assert.equal(c.status, 201);
      assert.ok(await login(srv, 'conductor3@bus.local'));
      await call(srv, 'PATCH', `/api/operator/conductors/${c.body.conductor_id}`, { token: tokens.operator, body: { status: 'INACTIVE' } });
      const r = await call(srv, 'POST', '/api/auth/login', { body: { email: 'conductor3@bus.local', password: 'password123' } });
      assert.equal(r.status, 401);
    });
  });

  describe('WebSocket', () => {
    test('a check-in reaches a passenger watching the trip within 2 seconds (FR / NFR)', async () => {
      const sock = await openSocket(srv, '/ws/trip/1', tokens.anil);
      const t0 = Date.now();
      await call(srv, 'POST', '/api/trips/1/location', { token: tokens.conductor1, body: checkIn(2, '08:12', 1) });
      const m = await sock.next((x) => x.event === 'trip.location.updated', 2000);
      assert.ok(Date.now() - t0 < 2000);
      assert.deepEqual([m.trip_id, m.payload.stop_id, m.payload.delay_min], [1, 2, 2]);
      sock.ws.close();
    });

    test('operator channel refuses passengers (403) and missing tokens (401); unknown path 404', async () => {
      await assert.rejects(openSocket(srv, '/ws/operator/dashboard', tokens.anil), { status: 403 });
      await assert.rejects(openSocket(srv, '/ws/trip/1', null), { status: 401 });
      await assert.rejects(openSocket(srv, '/ws/elsewhere', tokens.anil), { status: 404 });
    });
  });
});
