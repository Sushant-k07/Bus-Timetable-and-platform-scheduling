// E3 + E2 tests against the real PostgreSQL test database (handbook 4.20:
// "concurrency test with about 50 simultaneous requests for one seat (exactly
// one succeeds), stale check-in and priority-order tests").
// E1 is not built yet (Phase 4), so a small fake solve() stands in for it.
// Skipped when PostgreSQL is not running.

import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, checkConnection, closePool, resetDatabase, getTripSeats } from '../src/e2-database/index.js';
import { createConcurrencyEngine } from '../src/e3-concurrency/index.js';

const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';

after(closePool);

// one: reads a single row (to check what was saved).
async function one(sql, params) {
  return (await pool.query(sql, params)).rows[0];
}

// checkIn: a valid check-in for trip 1 at stop 2 (due 08:10 IST).
const checkIn = (extra = {}) => ({
  trip_id: 1, stop_id: 2, conductor_id: 1, event: 'DEPARTED',
  reported_at: '2026-11-20T08:16:00+05:30', seq_no: 1, ...extra,
});

describe('E3 with the database', { skip }, () => {
  beforeEach(async () => {
    await resetDatabase(pool);
  });

  test('50 simultaneous bookings (online and on-spot) for one seat: exactly one succeeds (NFR-08)', async () => {
    const e3 = createConcurrencyEngine();
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => e3.bookSeat(
      i % 2
        ? { trip_id: 1, seat_no: 20, passenger_name: `P${i}`, channel: 'ONLINE', user_id: 6, client_request_id: `e3-race-${i}` }
        : { trip_id: 1, seat_no: 20, passenger_name: `W${i}`, channel: 'ON_SPOT', conductor_id: 1, client_request_id: `e3-race-${i}` },
    )));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.ok(results.filter((r) => !r.ok).every((r) => r.error === 'SEAT_TAKEN'));
    assert.deepEqual((await getTripSeats(1)).booked_seats, [1, 2, 20]);
    assert.equal(e3.stats().seat_locks_held, 0);
  });

  test('check-in returns delay_min; repeated and older seq_no are STALE', async () => {
    const e3 = createConcurrencyEngine();
    assert.deepEqual(
      [(await e3.reportLocation(checkIn({ seq_no: 3 }))).delay_min],
      [6],
    );
    assert.deepEqual(await e3.reportLocation(checkIn({ seq_no: 3 })), { accepted: false, reason: 'STALE' });
    assert.deepEqual(await e3.reportLocation(checkIn({ seq_no: 2 })), { accepted: false, reason: 'STALE' });
    const count = await one('SELECT count(*)::int AS n FROM location_updates WHERE trip_id = 1');
    assert.equal(count.n, 1);
  });

  test('after a restart the stale filter still knows the last seq_no (read from E2)', async () => {
    await createConcurrencyEngine().reportLocation(checkIn({ seq_no: 5 }));
    const restarted = createConcurrencyEngine();
    assert.deepEqual(await restarted.reportLocation(checkIn({ seq_no: 4 })), { accepted: false, reason: 'STALE' });
    assert.equal((await restarted.reportLocation(checkIn({ seq_no: 6, stop_id: 3 }))).accepted, true);
  });

  test('invalid stop is refused by E2 and passed through', async () => {
    const r = await createConcurrencyEngine().reportLocation(checkIn({ stop_id: 7 }));
    assert.deepEqual([r.accepted, r.reason], [false, 'INVALID_STOP']);
  });

  test('breakdown: feedback -> event -> approve -> E1 picks bus 4 -> locked commit (handbook sequence 1)', async () => {
    const e3 = createConcurrencyEngine({
      solve: async (event) => ({ status: 'FEASIBLE', changes: [{ trip_id: event.trip_id, bus_id: 4 }], affected_trips: [event.trip_id] }),
    });
    const fb = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', remark: 'Engine failure', client_request_id: 'bd-1' });
    assert.equal(fb.ok, true);
    assert.equal(fb.event.status, 'PENDING');

    const approved = await e3.approveDisruption(fb.event.event_id, { deadline: '2026-11-20T08:00:00+05:30' });
    assert.deepEqual([approved.ok, approved.status], [true, 'IN_PROGRESS']);
    const outcome = await approved.done;
    assert.equal(outcome.status, 'RESOLVED');

    assert.equal((await one('SELECT bus_id FROM trips WHERE trip_id = 1')).bus_id, 4);
    assert.equal((await one('SELECT status FROM disruption_events WHERE event_id = $1', [fb.event.event_id])).status, 'RESOLVED');
    assert.equal(e3.stats().resource_locks_held, 0);
  });

  test('a solution that double-books a bus is rolled back, retried, then NO_FEASIBLE; schedule unchanged', async () => {
    // Bus 2 runs trip 3 (08:30-09:15), which overlaps trip 1 (08:00-08:45).
    const e3 = createConcurrencyEngine({
      maxSolveAttempts: 2,
      solve: async (event) => ({ status: 'FEASIBLE', changes: [{ trip_id: event.trip_id, bus_id: 2 }] }),
    });
    const fb = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', client_request_id: 'bd-2' });
    const outcome = await (await e3.approveDisruption(fb.event.event_id)).done;
    assert.deepEqual([outcome.status, outcome.reason], ['NO_FEASIBLE', 'RESOURCE_OVERLAP']);
    assert.equal((await one('SELECT bus_id FROM trips WHERE trip_id = 1')).bus_id, 1);
    assert.equal((await one('SELECT status FROM disruption_events WHERE event_id = $1', [fb.event.event_id])).status, 'NO_FEASIBLE');
  });

  test('two approved events: the one with the earlier deadline is solved first (EDF, D12)', async () => {
    const order = [];
    let firstStarted;
    const started = new Promise((r) => { firstStarted = r; });
    let unblock;
    const gate = new Promise((r) => { unblock = r; });
    const e3 = createConcurrencyEngine({
      solve: async (event) => {
        order.push(event.trip_id);
        if (order.length === 1) { firstStarted(); await gate; }
        return { status: 'NO_FEASIBLE', changes: [] };
      },
    });
    // Event for trip 5 keeps E1 busy while trips 6 and 2 wait.
    const ids = {};
    for (const trip_id of [5, 6, 2]) {
      const fb = await e3.reportFeedback({ trip_id, conductor_id: trip_id === 6 ? 2 : 1, type: 'DELAY', client_request_id: `d-${trip_id}` });
      ids[trip_id] = fb.event.event_id;
    }
    const busy = await e3.approveDisruption(ids[5], { deadline: '2026-11-20T10:00:00+05:30' });
    await started;
    const late = await e3.approveDisruption(ids[6], { deadline: '2026-11-20T09:30:00+05:30' });
    const urgent = await e3.approveDisruption(ids[2], { deadline: '2026-11-20T09:00:00+05:30' });
    unblock();
    await Promise.all([busy.done, late.done, urgent.done]);
    assert.deepEqual(order, [5, 2, 6]);
  });
});
