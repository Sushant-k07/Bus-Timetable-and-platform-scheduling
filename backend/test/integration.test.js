// Phase 7 integration scenarios: the whole system (E4 HTTP + WebSocket ->
// E3 -> E1 -> E2 -> PostgreSQL) driven the way the three screens use it.
// Each scenario follows a handbook sequence (4.14) or acceptance criterion
// and checks the measurable targets (Review 2 NFR-01..07, handbook NFR-08).
// docs/traceability.md maps every requirement to these tests.

import { describe, test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import * as e2 from '../src/e2-database/index.js';
import { Timetable, detectConflicts } from '../src/e1-scheduling/index.js';
import { startServer, call, login, waitFor, openSocket } from './helpers/api-server.js';

const { pool, checkConnection, closePool, resetDatabase } = e2;
const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';
after(closePool);

const at = (hhmm) => `2026-11-20T${hhmm}:00+05:30`;
const DAY = { from: new Date(at('00:00')), to: new Date('2026-11-21T00:00:00+05:30') };
let srv;
let tok;

// tripsTable: every trip row, keyed by id (to compare before / after).
async function tripsTable() {
  const { rows } = await pool.query('SELECT trip_id, bus_id, driver_id, platform_id, sched_dep, sched_arr, status, delay_min FROM trips ORDER BY trip_id');
  return Object.fromEntries(rows.map((r) => [r.trip_id, r]));
}

// changedTrips: ids whose row differs between two tripsTable() results.
function changedTrips(before, afterRows) {
  return Object.keys(afterRows).map(Number).filter((id) => JSON.stringify(before[id]) !== JSON.stringify(afterRows[id]));
}

// overlapsInDatabase: E1's validator over the whole day as stored (NFR-03).
async function overlapsInDatabase() {
  return detectConflicts(new Timetable(await e2.getSnapshot(DAY)))
    .filter((v) => ['BUS_OVERLAP', 'DRIVER_OVERLAP', 'PLATFORM_OVERLAP', 'TURNAROUND'].includes(v.type));
}

// fillTrip: books every free seat of a trip directly in the table (setup only).
async function fillTrip(trip_id) {
  await pool.query(
    `INSERT INTO bookings (trip_id, seat_no, user_id, passenger_name, channel, fare, client_request_id)
     SELECT $1, s, 6, 'Filler', 'ONLINE', 35, 'fill-' || $1 || '-' || s
       FROM generate_series(1, (SELECT capacity FROM buses b JOIN trips t ON t.bus_id = b.bus_id WHERE t.trip_id = $1)) s
      WHERE NOT EXISTS (SELECT 1 FROM bookings x WHERE x.trip_id = $1 AND x.seat_no = s AND x.status = 'CONFIRMED')`,
    [trip_id],
  );
}

describe('Integration scenarios', { skip }, () => {
  beforeEach(async () => {
    await resetDatabase(pool);
    srv = await startServer();
    tok = {
      operator: await login(srv, 'operator@bus.local'),
      conductor: await login(srv, 'conductor1@bus.local'),
      anil: await login(srv, 'anil@example.com'),
      kiran: await login(srv, 'kiran@example.com'),
    };
  });
  afterEach(async () => {
    await srv.close();
  });

  test('S1 breakdown, conductor to revised schedule (sequence 1; FR-05, FR-09, FR-12, NFR-01/03/04/06/07)', async (t) => {
    const opWs = await openSocket(srv, '/ws/operator/dashboard', tok.operator);
    const paxWs = await openSocket(srv, '/ws/trip/2', tok.anil); // a passenger on a LATER trip of the broken bus
    await call(srv, 'POST', '/api/trips/1/location', { token: tok.conductor, body: { stop_id: 2, event: 'DEPARTED', reported_at: at('08:11'), seq_no: 1 } });
    const before = await tripsTable();

    // conductor: one action
    const fb = await call(srv, 'POST', '/api/trips/1/feedback', { token: tok.conductor, body: { type: 'BREAKDOWN', remark: 'Clutch failure', client_request_id: 's1' } });
    assert.equal(fb.status, 202);
    await opWs.next((m) => m.event === 'feedback.alert' && m.payload.event_id === fb.body.event_id);

    // operator: NFR-06 "within 3 user actions": the alert is on the dashboard; one click (Approve)
    const t0 = Date.now();
    const ap = await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tok.operator });
    assert.equal(ap.status, 202);
    const resolved = await opWs.next((m) => m.event === 'disruption.updated' && m.payload.status === 'RESOLVED', 5000);
    const decisionMs = Date.now() - t0;
    assert.ok(decisionMs < 5000, `NFR-01 decision took ${decisionMs} ms`);
    const opChange = await opWs.next((m) => m.event === 'schedule.changed');
    t.diagnostic(`approve -> decision ${decisionMs} ms; approve -> dashboard update ${Date.now() - t0} ms`);
    assert.ok(Date.now() - t0 < 2000, 'NFR-04 dashboard got the committed change within 2 s of approval');

    // FR-09: passenger of trip 2 is told about the new bus
    const paxChange = await paxWs.next((m) => m.event === 'schedule.changed');
    assert.ok(paxChange.payload.bus_id && paxChange.payload.bus_id !== 1);
    assert.ok(opChange.payload.trip_id);

    // FR-05 / NFR-07: only the broken bus's trips changed, and only their bus
    const afterRows = await tripsTable();
    const changed = changedTrips(before, afterRows);
    assert.deepEqual(changed, [1, 2, 5]);
    assert.deepEqual(resolved.payload.affected_trips, [1, 2, 5]);
    for (const id of changed) {
      assert.notEqual(afterRows[id].bus_id, 1);
      assert.equal(afterRows[id].driver_id, before[id].driver_id, 'D4: driver stays');
      assert.equal(afterRows[id].sched_dep.getTime(), before[id].sched_dep.getTime(), 'no late start needed');
    }
    assert.equal(afterRows[1].status, 'RUNNING', 'breakdown trip runs again');
    // NFR-03: 0 overlaps after validation
    assert.deepEqual(await overlapsInDatabase(), []);
    opWs.ws.close();
    paxWs.ws.close();
  });

  test('S2 same seat online and on-spot at the same moment (sequence 2; FR-02, FR-10, FR-13, NFR-08)', async () => {
    const [online, onSpot] = await Promise.all([
      call(srv, 'POST', '/api/trips/1/bookings', { token: tok.anil, body: { seat_no: 7, client_request_id: 's2-online' } }),
      call(srv, 'POST', '/api/trips/1/bookings', { token: tok.conductor, body: { seat_no: 7, client_request_id: 's2-spot' } }),
    ]);
    const statuses = [online.status, onSpot.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    const loser = online.status === 409 ? online : onSpot;
    assert.equal(loser.body.error, 'SEAT_TAKEN');
    // the loser picks another seat
    const retry = await call(srv, 'POST', '/api/trips/1/bookings', {
      token: loser === online ? tok.anil : tok.conductor, body: { seat_no: 8, client_request_id: 's2-retry' },
    });
    assert.equal(retry.status, 201);
    const sold = await pool.query("SELECT seat_no, count(*)::int AS n FROM bookings WHERE trip_id = 1 AND status = 'CONFIRMED' GROUP BY seat_no HAVING count(*) > 1");
    assert.equal(sold.rowCount, 0, 'no seat sold twice');
    // FR-13: the operator sees the on-spot sales
    const dash = await call(srv, 'GET', '/api/operator/dashboard?date=2026-11-20', { token: tok.operator });
    const t1 = dash.body.trips.find((t) => t.trip_id === 1);
    assert.deepEqual([t1.booked_seats, t1.on_spot_seats], [4, 2]); // seed: 1 online + 1 on-spot
  });

  test('S3 conductor check-ins with a lost network: queued updates sent later in order (sequence 3; FR-11, FR-13)', async () => {
    const opWs = await openSocket(srv, '/ws/operator/dashboard', tok.operator);
    const post = (body) => call(srv, 'POST', '/api/trips/1/location', { token: tok.conductor, body });
    assert.equal((await post({ stop_id: 2, event: 'DEPARTED', reported_at: at('08:10'), seq_no: 1 })).body.trip_status, 'RUNNING');
    // no network for two stops: the phone queues seq 2 and 3, then sends them in order
    const queued = [
      { stop_id: 3, event: 'DEPARTED', reported_at: at('08:26'), seq_no: 2 }, // 8 min late
      { stop_id: 4, event: 'DEPARTED', reported_at: at('08:33'), seq_no: 3 }, // 3 min late
    ];
    const results = [];
    for (const body of queued) results.push((await post(body)).body);
    assert.deepEqual(results.map((r) => [r.accepted, r.delay_min, r.trip_status]), [[true, 8, 'DELAYED'], [true, 3, 'RUNNING']]);
    // the phone was not sure seq 2 arrived and resends it: dropped as stale, state unchanged
    assert.deepEqual((await post(queued[0])).body, { accepted: false, reason: 'STALE' });
    // FR-13: operator sees the latest location live and on the dashboard
    const live = await opWs.next((m) => m.event === 'trip.location.updated' && m.payload.seq_no === 3);
    assert.equal(live.payload.stop_id, 4);
    const dash = await call(srv, 'GET', '/api/operator/dashboard?date=2026-11-20', { token: tok.operator });
    assert.equal(dash.body.trips.find((t) => t.trip_id === 1).last_location.stop_name, 'Navanagar');
    // arrive at the last stop: trip and its bookings complete
    assert.equal((await post({ stop_id: 5, event: 'ARRIVED', reported_at: at('08:47'), seq_no: 4 })).body.trip_status, 'COMPLETED');
    opWs.ws.close();
  });

  test('S4 delay cascade with platform reallocation (FR-06, FR-07, FR-09, NFR-07)', async () => {
    const paxWs = await openSocket(srv, '/ws/trip/2', tok.kiran);
    const before = await tripsTable();
    const ev = await call(srv, 'POST', '/api/disruptions', { token: tok.operator, body: { trip_id: 1, type: 'DELAY', delay_min: 30 } });
    const done = waitFor(srv.notifier, 'operator', (m) => m.event === 'disruption.updated' && m.payload.status === 'RESOLVED', 5000);
    await call(srv, 'POST', `/api/disruptions/${ev.body.event_id}/approve`, { token: tok.operator });
    await done;
    const afterRows = await tripsTable();
    assert.deepEqual(changedTrips(before, afterRows), [1, 2, 5], 'only the delayed trip and its dependants');
    assert.equal(afterRows[2].sched_dep.getTime(), Date.parse(at('09:25')));
    assert.equal(afterRows[2].platform_id, 1, 'moved off platform 2 where trip 6 leaves at 09:30');
    const msg = await paxWs.next((m) => m.event === 'schedule.changed');
    assert.equal(new Date(msg.payload.sched_dep).getTime(), Date.parse(at('09:25')));
    assert.deepEqual(await overlapsInDatabase(), []);
    paxWs.ws.close();
  });

  test('S5 no feasible replacement: nothing changes, operator decides (FR-05 no-solution, NFR-02, D14)', async () => {
    await pool.query("UPDATE buses SET status = 'MAINTENANCE' WHERE bus_id <> 1");
    const before = await tripsTable();
    await call(srv, 'POST', '/api/trips/1/location', { token: tok.conductor, body: { stop_id: 2, event: 'DEPARTED', reported_at: at('08:10'), seq_no: 1 } });
    const fb = await call(srv, 'POST', '/api/trips/1/feedback', { token: tok.conductor, body: { type: 'BREAKDOWN', client_request_id: 's5' } });
    const outcome = waitFor(srv.notifier, 'operator', (m) => m.event === 'disruption.updated' && m.payload.status === 'NO_FEASIBLE', 5000);
    await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tok.operator });
    assert.equal((await outcome).payload.reason, 'NO_REPLACEMENT_BUS');
    const afterRows = await tripsTable();
    for (const id of [2, 3, 4, 5, 6]) assert.deepEqual(afterRows[id], before[id], `trip ${id} untouched`);
    assert.deepEqual([afterRows[1].bus_id, afterRows[1].status], [1, 'BREAKDOWN']);
    // manual intervention: the operator cancels the trip; its bookings are cancelled with it
    const c = await call(srv, 'POST', '/api/trips/1/cancel', { token: tok.operator });
    assert.deepEqual(c.body, { trip_id: 1, status: 'CANCELLED', bookings_cancelled: 2 });
  });

  test('S6 full bus: next service with seats is offered, or a clear "none" (FR-08, FR-01)', async () => {
    await fillTrip(1);
    let r = await call(srv, 'GET', '/api/routes?from=1&to=5&date=2026-11-20');
    const t1 = r.body.find((t) => t.trip_id === 1);
    assert.equal(t1.available_seats, 0);
    assert.equal(t1.next_available.trip_id, 3);
    assert.equal(r.body.find((t) => t.trip_id === 3).next_available, null, 'trips with seats need no alternative');
    await fillTrip(3);
    await fillTrip(5);
    r = await call(srv, 'GET', '/api/routes?from=1&to=5&date=2026-11-20');
    assert.ok(r.body.every((t) => t.available_seats === 0 && t.next_available === null));
    const full = await call(srv, 'POST', '/api/trips/1/bookings', { token: tok.anil, body: { seat_no: 40, client_request_id: 's6' } });
    assert.equal(full.body.error, 'SEAT_TAKEN');
  });

  test('S7 every protected operation refuses callers without the right role (NFR-05)', async () => {
    const protectedCalls = [
      ['GET', '/api/trips/1/seats'], ['GET', '/api/trips/1/status'], ['POST', '/api/trips/1/bookings'],
      ['POST', '/api/trips/1/location'], ['POST', '/api/trips/1/feedback'], ['POST', '/api/trips/1/cancel'],
      ['GET', '/api/bookings/mine'], ['POST', '/api/bookings/1/cancel'], ['GET', '/api/conductor/trips'],
      ['GET', '/api/operator/dashboard'], ['GET', '/api/disruptions'], ['POST', '/api/disruptions'],
      ['POST', '/api/disruptions/1/approve'], ['POST', '/api/disruptions/1/dismiss'], ['GET', '/api/operator/feedback'],
      ['POST', '/api/feedback/1/ack'], ['GET', '/api/operator/trips'], ['POST', '/api/operator/trips'],
      ['PATCH', '/api/operator/trips/1'], ['GET', '/api/operator/buses'], ['POST', '/api/operator/buses'],
      ['PATCH', '/api/operator/buses/1'], ['GET', '/api/operator/routes'], ['POST', '/api/operator/conductors'],
    ];
    for (const [method, path] of protectedCalls) {
      const r = await call(srv, method, path, { body: method === 'GET' ? undefined : {} });
      assert.equal(r.status, 401, `${method} ${path} without login -> ${r.status}`);
    }
    const operatorOnly = protectedCalls.filter(([, p]) => p.includes('/operator/') || p.includes('/disruptions') || p.includes('/ack') || p.endsWith('/cancel') && p.includes('/trips/'));
    for (const [method, path] of operatorOnly) {
      for (const who of ['anil', 'conductor']) {
        const r = await call(srv, method, path, { token: tok[who], body: method === 'GET' ? undefined : {} });
        assert.equal(r.status, 403, `${who} ${method} ${path} -> ${r.status}`);
      }
    }
  });
});
