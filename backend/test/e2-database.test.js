// Phase 2 tests for E2 (handbook 4.20: "constraint, rollback and
// duplicate-seat tests"). They run against the separate test database and
// rebuild it from db/migrations + db/seed before every test.
// Seed facts used below: trip 1 (R1, bus 1, 40 seats) has seat 1 and 2
// CONFIRMED and seat 3 CANCELLED; trips 1 -> 2 -> 5 share bus 1 / driver 1.

import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool, checkConnection, closePool, resetDatabase,
  bookSeat, cancelBooking, commitSchedule, getSnapshot,
  storeLocationUpdate, storeFeedback, openDisruptionEvent, updateDisruptionStatus,
  searchTrips, getTripSeats, getLastLocation,
} from '../src/e2-database/index.js';

const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';

after(closePool);

// online: builds a valid ONLINE booking request; `extra` overrides fields.
function online(extra = {}) {
  return {
    trip_id: 1, seat_no: 10, passenger_name: 'Test Passenger', channel: 'ONLINE',
    user_id: 6, client_request_id: `req-${Math.random()}`, ...extra,
  };
}

// tripRow: reads one trip straight from the table (to check what was saved).
async function tripRow(id) {
  return (await pool.query('SELECT * FROM trips WHERE trip_id = $1', [id])).rows[0];
}

describe('E2 database', { skip }, () => {
  beforeEach(async () => {
    await resetDatabase(pool);
  });

  describe('schema', () => {
    test('has exactly the 14 handbook tables (D5)', async () => {
      const { rows } = await pool.query(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
      );
      assert.deepEqual(rows.map((r) => r.table_name), [
        'bookings', 'buses', 'conductors', 'disruption_events', 'drivers', 'feedback',
        'location_updates', 'platforms', 'route_stops', 'routes', 'stops', 'trip_dependency',
        'trips', 'users',
      ]);
    });

    test('rejects a status value outside the enum', async () => {
      await assert.rejects(
        pool.query("UPDATE trips SET status = 'FLYING' WHERE trip_id = 1"),
        { code: '23514' },
      );
    });

    test('rejects an on-spot booking without a conductor', async () => {
      const r = await bookSeat(online({ channel: 'ON_SPOT', user_id: null }));
      assert.equal(r.ok, false);
      assert.equal(r.error, 'INVALID_VALUE');
    });
  });

  describe('bookSeat', () => {
    test('books a free seat with fare = routes.base_fare (D4)', async () => {
      const r = await bookSeat(online());
      assert.equal(r.ok, true);
      assert.equal(r.status, 'CONFIRMED');
      assert.equal(r.fare, '35.00');
      assert.equal(r.duplicate, false);
    });

    test('second booking of the same seat gets SEAT_TAKEN, across channels', async () => {
      const r = await bookSeat(online({ seat_no: 2 })); // seat 2 sold on-spot in seed
      assert.deepEqual([r.ok, r.error], [false, 'SEAT_TAKEN']);
    });

    test('a cancelled seat can be sold again (D8)', async () => {
      const r = await bookSeat(online({ seat_no: 3 }));
      assert.equal(r.ok, true);
    });

    test('same client_request_id twice returns the same booking (offline resend)', async () => {
      const req = online({ client_request_id: 'phone-42-ticket-7' });
      const first = await bookSeat(req);
      const again = await bookSeat(req);
      assert.equal(again.ok, true);
      assert.equal(again.duplicate, true);
      assert.equal(again.booking_id, first.booking_id);
      const count = await pool.query("SELECT count(*)::int AS n FROM bookings WHERE client_request_id = 'phone-42-ticket-7'");
      assert.equal(count.rows[0].n, 1);
    });

    test('on-spot booking by a conductor works', async () => {
      const r = await bookSeat(online({ channel: 'ON_SPOT', user_id: null, conductor_id: 1, passenger_name: 'Walk-in' }));
      assert.equal(r.ok, true);
    });

    test('seat number above bus capacity -> INVALID_SEAT (trigger)', async () => {
      const r = await bookSeat(online({ seat_no: 41 }));
      assert.deepEqual([r.ok, r.error], [false, 'INVALID_SEAT']);
    });

    test('unknown trip -> TRIP_NOT_FOUND', async () => {
      const r = await bookSeat(online({ trip_id: 999 }));
      assert.deepEqual([r.ok, r.error], [false, 'TRIP_NOT_FOUND']);
    });

    test('cancelled trip -> TRIP_NOT_BOOKABLE (trigger)', async () => {
      await pool.query("UPDATE trips SET status = 'CANCELLED' WHERE trip_id = 1");
      const r = await bookSeat(online());
      assert.deepEqual([r.ok, r.error], [false, 'TRIP_NOT_BOOKABLE']);
    });

    test('50 simultaneous requests for one seat: exactly one succeeds (NFR-08)', async () => {
      const results = await Promise.all(
        Array.from({ length: 50 }, (_, i) => bookSeat(online({ seat_no: 20, client_request_id: `race-${i}` }))),
      );
      assert.equal(results.filter((r) => r.ok).length, 1);
      assert.ok(results.filter((r) => !r.ok).every((r) => r.error === 'SEAT_TAKEN'));
      const seats = await getTripSeats(1);
      assert.deepEqual(seats.booked_seats, [1, 2, 20]);
    });

    test('cancelBooking frees the seat; cancelling twice is refused', async () => {
      assert.deepEqual(await cancelBooking(1), { ok: true, booking_id: 1 });
      assert.deepEqual(await cancelBooking(1), { ok: false, error: 'BOOKING_NOT_ACTIVE' });
      assert.equal((await bookSeat(online({ seat_no: 1 }))).ok, true);
    });
  });

  describe('commitSchedule', () => {
    test('replaces the bus of a trip (breakdown, D4: bus only)', async () => {
      const r = await commitSchedule([{ trip_id: 1, bus_id: 4 }]);
      assert.deepEqual(r, { status: 'COMMITTED', trip_ids: [1] });
      const t = await tripRow(1);
      assert.equal(t.bus_id, 4);
      assert.equal(t.driver_id, 1);
    });

    test('bus double-booked in time -> ROLLED_BACK RESOURCE_OVERLAP, nothing saved', async () => {
      // trip 3 (08:30-09:15) on bus 1 clashes with trip 2 (09:00-09:45) on bus 1
      const r = await commitSchedule([{ trip_id: 3, bus_id: 1 }]);
      assert.equal(r.status, 'ROLLED_BACK');
      assert.equal(r.reason, 'RESOURCE_OVERLAP');
      assert.equal((await tripRow(3)).bus_id, 2);
    });

    test('driver double-booked -> RESOURCE_OVERLAP', async () => {
      const r = await commitSchedule([{ trip_id: 4, driver_id: 1 }]); // trip 4 08:15-09:00 vs trip 1 08:00-08:45
      assert.equal(r.reason, 'RESOURCE_OVERLAP');
    });

    test('back-to-back trips on one bus are allowed (overlap boundary)', async () => {
      // trip 1 ends 08:45; move trip 2 to start exactly 08:45
      const r = await commitSchedule([{ trip_id: 2, sched_dep: '2026-11-20T08:45:00+05:30', sched_arr: '2026-11-20T09:30:00+05:30' }]);
      assert.equal(r.status, 'COMMITTED');
    });

    test('swapping buses between two overlapping trips works in one transaction', async () => {
      const r = await commitSchedule([{ trip_id: 3, bus_id: 3 }, { trip_id: 4, bus_id: 2 }]);
      assert.equal(r.status, 'COMMITTED');
      assert.equal((await tripRow(3)).bus_id, 3);
      assert.equal((await tripRow(4)).bus_id, 2);
    });

    test('platform: departures 15 min apart are fine, 10 min apart clash (D4)', async () => {
      // platform 1 has trips departing 08:00 and 08:30; trip 4 departs 08:15
      const ok = await commitSchedule([{ trip_id: 4, platform_id: 1 }]);
      assert.equal(ok.status, 'COMMITTED');
      const clash = await commitSchedule([{ trip_id: 4, sched_dep: '2026-11-20T08:10:00+05:30' }]);
      assert.equal(clash.status, 'ROLLED_BACK');
      assert.equal(clash.reason, 'PLATFORM_OVERLAP');
    });

    test('all-or-nothing: one bad change undoes the good ones', async () => {
      const r = await commitSchedule([{ trip_id: 1, delay_min: 7 }, { trip_id: 999, delay_min: 7 }]);
      assert.equal(r.reason, 'TRIP_NOT_FOUND');
      assert.equal((await tripRow(1)).delay_min, 0);
    });

    test('refuses fields E1 may not change, and empty change lists', async () => {
      assert.equal((await commitSchedule([{ trip_id: 1, route_id: 2 }])).reason, 'INVALID_CHANGE');
      assert.equal((await commitSchedule([])).reason, 'NO_CHANGES');
    });

    test('resolves the disruption event in the same transaction', async () => {
      const ev = await openDisruptionEvent({ trip_id: 1, type: 'BREAKDOWN', source: 'OPERATOR' });
      await updateDisruptionStatus(ev.event_id, { from: ['PENDING'], to: 'IN_PROGRESS' });
      const r = await commitSchedule([{ trip_id: 1, bus_id: 4 }], { event_id: ev.event_id });
      assert.equal(r.status, 'COMMITTED');
      const row = await pool.query('SELECT status FROM disruption_events WHERE event_id = $1', [ev.event_id]);
      assert.equal(row.rows[0].status, 'RESOLVED');
    });

    test('event not IN_PROGRESS -> whole commit rolled back', async () => {
      const ev = await openDisruptionEvent({ trip_id: 1, type: 'BREAKDOWN', source: 'OPERATOR' });
      const r = await commitSchedule([{ trip_id: 1, bus_id: 4 }], { event_id: ev.event_id });
      assert.equal(r.reason, 'EVENT_NOT_IN_PROGRESS');
      assert.equal((await tripRow(1)).bus_id, 1);
    });
  });

  describe('getSnapshot', () => {
    test('returns trips overlapping the window, resources and dependencies', async () => {
      const s = await getSnapshot({ from: '2026-11-20T08:00:00+05:30', to: '2026-11-20T09:00:00+05:30' });
      assert.deepEqual(s.trips.map((t) => t.trip_id), [1, 4, 3]); // ordered by departure
      assert.equal(s.trips.find((t) => t.trip_id === 1).booked_seats, 2);
      assert.equal(s.buses.length, 5);
      assert.equal(s.drivers.length, 5);
      assert.equal(s.platforms.length, 3);
      assert.deepEqual(
        s.dependencies.map((d) => [d.prev_trip_id, d.next_trip_id]),
        [[1, 2], [3, 6]],
      );
    });
  });

  describe('conductor events', () => {
    const checkIn = (extra = {}) => ({
      trip_id: 1, stop_id: 2, conductor_id: 1, event: 'DEPARTED',
      reported_at: '2026-11-20T08:16:00+05:30', seq_no: 1, ...extra,
    });

    test('check-in is stored and returns the scheduled time at that stop', async () => {
      const r = await storeLocationUpdate(checkIn());
      assert.equal(r.accepted, true);
      // stop 2 is 10 min after departure (08:00 IST = 02:30 UTC)
      assert.equal(r.scheduled_at.toISOString(), '2026-11-20T02:40:00.000Z');
      const last = await getLastLocation(1);
      assert.equal(last.stop_name, 'Unkal Lake');
    });

    test('stop not on the route -> INVALID_STOP (trigger)', async () => {
      const r = await storeLocationUpdate(checkIn({ stop_id: 7 }));
      assert.deepEqual([r.accepted, r.reason], [false, 'INVALID_STOP']);
    });

    test('same seq_no twice -> STALE', async () => {
      await storeLocationUpdate(checkIn());
      const r = await storeLocationUpdate(checkIn());
      assert.deepEqual([r.accepted, r.reason], [false, 'STALE']);
    });

    test('feedback resend with same client_request_id is stored once', async () => {
      const fb = { trip_id: 1, conductor_id: 1, type: 'OVERCROWDED', remark: 'Full', client_request_id: 'fb-1' };
      const a = await storeFeedback(fb);
      const b = await storeFeedback(fb);
      assert.equal(a.duplicate, false);
      assert.equal(b.duplicate, true);
      assert.equal(a.feedback_id, b.feedback_id);
    });

    test('duplicate disruption reports merge into one open event (4.17)', async () => {
      const a = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'CONDUCTOR', delay_min: 6 });
      const b = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'CONDUCTOR', delay_min: 9 });
      assert.equal(a.merged, false);
      assert.equal(b.merged, true);
      assert.equal(b.event_id, a.event_id);
      const row = await pool.query('SELECT delay_min FROM disruption_events WHERE event_id = $1', [a.event_id]);
      assert.equal(row.rows[0].delay_min, 9);
    });

    test('after dismissal a new report opens a new event; approving twice is refused', async () => {
      const a = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'CONDUCTOR' });
      assert.equal((await updateDisruptionStatus(a.event_id, { from: ['PENDING'], to: 'DISMISSED' })).ok, true);
      assert.equal((await updateDisruptionStatus(a.event_id, { from: ['PENDING'], to: 'IN_PROGRESS' })).error, 'INVALID_EVENT_STATE');
      const b = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'CONDUCTOR' });
      assert.notEqual(b.event_id, a.event_id);
    });
  });

  describe('read queries', () => {
    test('searchTrips finds trips in travel direction only, with free seats', async () => {
      const forward = await searchTrips({ from_stop_id: 2, to_stop_id: 5, date: '2026-11-20' });
      assert.deepEqual(forward.map((t) => t.trip_id), [1, 3, 5]);
      assert.equal(forward[0].seats_available, 38);
      const backward = await searchTrips({ from_stop_id: 5, to_stop_id: 2, date: '2026-11-20' });
      assert.deepEqual(backward.map((t) => t.trip_id), [2, 6]);
      const otherDay = await searchTrips({ from_stop_id: 2, to_stop_id: 5, date: '2026-11-21' });
      assert.equal(otherDay.length, 0);
    });

    test('getTripSeats lists confirmed seats only; unknown trip -> null', async () => {
      assert.deepEqual(await getTripSeats(1), { trip_id: 1, capacity: 40, booked_seats: [1, 2] });
      assert.equal(await getTripSeats(999), null);
    });
  });
});
