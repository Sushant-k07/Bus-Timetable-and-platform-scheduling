// E1 unit tests (handbook 4.20: "unit tests for overlap boundaries, heap
// ordering, BFS delay propagation and no-feasible case"). Pure functions,
// no database: the snapshot below mirrors db/seed/001_sample_data.sql.
// Run with:  cd backend && npm test

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  solve, createSolver, Timetable, overlaps, detectConflicts, validateSchedule,
  candidatesFor, disruptionCost, propagateDelay, allocatePlatforms, MinHeap,
} from '../src/e1-scheduling/index.js';

// at: '08:00' -> ISO time on the seed day (IST).
const at = (hhmm) => `2026-11-20T${hhmm}:00+05:30`;
// iso: same moment as at(), but as the UTC string E1 returns.
const iso = (hhmm) => new Date(at(hhmm)).toISOString();

// trip: one snapshot trip row.
function trip(trip_id, bus_id, driver_id, platform_id, dep, arr, extra = {}) {
  return { trip_id, route_id: 1, bus_id, driver_id, conductor_id: null, platform_id,
    sched_dep: new Date(at(dep)), sched_arr: new Date(at(arr)), status: 'SCHEDULED', delay_min: 0, booked_seats: 0, ...extra };
}

// seedSnapshot: the sample data as E2's getSnapshot would return it.
// Bus 1 / driver 1: trips 1 -> 2 -> 5. Bus 2 / driver 2: trips 3 -> 6.
// Bus 4 is a free spare (30 seats); bus 5 is in maintenance.
function seedSnapshot() {
  return {
    trips: [
      trip(1, 1, 1, 1, '08:00', '08:45', { booked_seats: 2 }),
      trip(2, 1, 1, 2, '09:00', '09:45'),
      trip(3, 2, 2, 1, '08:30', '09:15'),
      trip(4, 3, 3, 3, '08:15', '09:00'),
      trip(5, 1, 1, 1, '10:00', '10:45'),
      trip(6, 2, 2, 2, '09:30', '10:15'),
    ],
    buses: [
      { bus_id: 1, capacity: 40, status: 'ACTIVE' },
      { bus_id: 2, capacity: 40, status: 'ACTIVE' },
      { bus_id: 3, capacity: 50, status: 'ACTIVE' },
      { bus_id: 4, capacity: 30, status: 'ACTIVE' },
      { bus_id: 5, capacity: 40, status: 'MAINTENANCE' },
    ],
    drivers: [1, 2, 3, 4].map((driver_id) => ({ driver_id, status: 'ACTIVE' })),
    platforms: [1, 2, 3].map((platform_id) => ({ platform_id, status: 'ACTIVE' })),
    dependencies: [
      { prev_trip_id: 1, next_trip_id: 2, min_turnaround_min: 10 },
      { prev_trip_id: 2, next_trip_id: 5, min_turnaround_min: 10 },
      { prev_trip_id: 3, next_trip_id: 6, min_turnaround_min: 10 },
    ],
  };
}

describe('min-heap', () => {
  test('pops 500 random numbers in sorted order', () => {
    const h = new MinHeap((a, b) => a < b);
    const nums = Array.from({ length: 500 }, () => Math.floor(Math.random() * 10_000));
    nums.forEach((n) => h.push(n));
    const out = [];
    while (h.size) out.push(h.pop());
    assert.deepEqual(out, [...nums].sort((a, b) => a - b));
  });
});

describe('conflict detection (hash map + interval overlap)', () => {
  test('overlap boundaries: back-to-back is fine, one minute overlap is a conflict', () => {
    const m = (hhmm) => Date.parse(at(hhmm));
    assert.equal(overlaps(m('08:00'), m('09:00'), m('09:00'), m('10:00')), false);
    assert.equal(overlaps(m('08:00'), m('09:01'), m('09:00'), m('10:00')), true);
    assert.equal(overlaps(m('08:00'), m('10:00'), m('08:30'), m('09:00')), true); // one inside the other
  });

  test('the seed timetable has 0 conflicts', () => {
    assert.deepEqual(validateSchedule(new Timetable(seedSnapshot())), { valid: true, violations: [] });
  });

  test('finds bus and driver double-booking', () => {
    const s = seedSnapshot();
    s.trips[2].bus_id = 1; // trip 3 (08:30) on bus 1, which runs trip 1 until 08:45
    s.trips[2].driver_id = 1;
    const types = detectConflicts(new Timetable(s)).map((v) => `${v.type} ${v.trip_ids}`);
    assert.ok(types.includes('BUS_OVERLAP 1,3'));
    assert.ok(types.includes('DRIVER_OVERLAP 1,3'));
  });

  test('platform: departures 15 min apart are fine, 14 min apart clash (D4)', () => {
    const s = seedSnapshot();
    s.trips[3].platform_id = 1; // trip 4 departs 08:15, trip 1 08:00, same platform
    assert.equal(detectConflicts(new Timetable(s)).length, 0);
    s.trips[3].sched_dep = new Date(at('08:14'));
    const v = detectConflicts(new Timetable(s));
    assert.deepEqual(v.map((x) => [x.type, x.trip_ids]), [['PLATFORM_OVERLAP', [1, 4]]]);
  });

  test('turnaround, unavailable resources and bad times are reported', () => {
    const s = seedSnapshot();
    s.trips[1].sched_dep = new Date(at('08:50')); // only 5 min after trip 1, needs 10
    s.trips[5].bus_id = 5; // bus in maintenance
    s.trips[3].sched_arr = s.trips[3].sched_dep;
    const types = detectConflicts(new Timetable(s)).map((v) => v.type).sort();
    assert.deepEqual(types, ['INVALID_TIME', 'RESOURCE_UNAVAILABLE', 'TURNAROUND']);
  });

  test('`only` limits the report to the given trips', () => {
    const s = seedSnapshot();
    s.trips[2].bus_id = 1;
    assert.equal(detectConflicts(new Timetable(s), { only: new Set([6]) }).length, 0);
  });
});

describe('replacement bus (flowchart 1: filter + min-heap + greedy)', () => {
  test('candidates for trip 1 come out cheapest first: spare bus 4, then bus 3, then bus 2', () => {
    const tt = new Timetable(seedSnapshot());
    const heap = candidatesFor(tt, tt.trip(1), 1);
    const out = [];
    while (heap.size) out.push(heap.pop());
    // bus 3 is busy until 09:00 (60 min late). Bus 2 is busy until 09:15 and
    // again from 09:30, a gap too short for a 45 min trip, so it is free only
    // from 10:15 (135 min late). Bus 1 is the broken one and bus 5 is in
    // maintenance: both filtered out.
    assert.deepEqual(out.map((c) => [c.bus_id, c.late_min, c.cost]), [[4, 0, 0], [3, 60, 60], [2, 135, 135]]);
  });

  test('disruption cost = minutes late + 10 if the bus is too small (D4)', () => {
    assert.equal(disruptionCost(0, 30, 2), 0);
    assert.equal(disruptionCost(0, 30, 35), 10);
    assert.equal(disruptionCost(12, 40, 40), 12);
  });

  test('breakdown of bus 1 on trip 1: trips 1, 2 and 5 all get a bus that is free on time; driver stays (D4)', () => {
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, seedSnapshot());
    assert.equal(r.status, 'FEASIBLE');
    // Trip 1 (08:00): only spare bus 4 is free -> cost 0.
    // Trips 2 (09:00) and 5 (10:00): bus 3 is free again from 09:00 and bus 4
    // too; both cost 0, so the tie goes to the lower bus id (3).
    assert.deepEqual(r.changes, [{ trip_id: 1, bus_id: 4 }, { trip_id: 2, bus_id: 3 }, { trip_id: 5, bus_id: 3 }]);
    assert.deepEqual(r.assignments.map((a) => a.cost), [0, 0, 0]);
    assert.deepEqual(r.affected_trips, [1, 2, 5]);
  });

  test('breakdown on trip 2 leaves the earlier trip 1 alone', () => {
    const r = solve({ event_id: 1, trip_id: 2, type: 'BREAKDOWN' }, seedSnapshot());
    assert.deepEqual(r.changes.map((c) => c.trip_id), [2, 5]);
  });

  test('a small bus is avoided when a bigger one is just as quick', () => {
    const s = seedSnapshot();
    s.trips[0].booked_seats = 35; // bus 4 has only 30 seats -> cost 10
    s.trips.push(trip(7, 6, 4, 3, '06:00', '06:30'));
    s.buses.push({ bus_id: 6, capacity: 45, status: 'ACTIVE' });
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, s);
    assert.deepEqual(r.changes[0], { trip_id: 1, bus_id: 6 });
  });

  test('a busy bus is used with a late start, and later trips are pushed back', () => {
    const s = seedSnapshot();
    s.buses = s.buses.filter((b) => b.bus_id !== 4); // no spare
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, s);
    assert.equal(r.status, 'FEASIBLE');
    assert.deepEqual(r.assignments[0], { trip_id: 1, bus_id: 3, late_min: 60, cost: 60 });
    assert.equal(r.changes[0].sched_dep, iso('09:00'));
    const tt = new Timetable(s);
    for (const c of r.changes) Object.assign(tt.trip(c.trip_id), {
      bus_id: c.bus_id ?? tt.trip(c.trip_id).bus_id,
      platform_id: c.platform_id ?? tt.trip(c.trip_id).platform_id,
      dep: c.sched_dep ? Date.parse(c.sched_dep) : tt.trip(c.trip_id).dep,
      arr: c.sched_arr ? Date.parse(c.sched_arr) : tt.trip(c.trip_id).arr,
    });
    assert.deepEqual(detectConflicts(tt), [], 'the revised schedule must have 0 violations');
  });

  test('validation fails for the cheapest candidate -> the next one is tried', () => {
    // Trip A on broken bus 1. Bus 3 (cost 5: free at 08:05) would move A's
    // departure to 08:05, clashing with trip P on the only platform.
    // Bus 2 (cost 10: too small) keeps 08:00 and passes.
    const s = {
      trips: [
        trip(1, 1, 1, 1, '08:00', '09:00', { booked_seats: 20 }),
        trip(2, 3, 2, 1, '07:30', '08:05'),
        trip(3, 9, 3, 1, '08:18', '09:00'),
      ],
      buses: [
        { bus_id: 1, capacity: 40, status: 'ACTIVE' },
        { bus_id: 2, capacity: 10, status: 'ACTIVE' },
        { bus_id: 3, capacity: 50, status: 'ACTIVE' },
      ],
      drivers: [], platforms: [{ platform_id: 1, status: 'ACTIVE' }], dependencies: [],
    };
    const tt = new Timetable(s);
    const heap = candidatesFor(tt, tt.trip(1), 1);
    assert.deepEqual([heap.pop().bus_id, heap.pop().bus_id], [3, 2]);
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, s);
    assert.deepEqual(r.changes, [{ trip_id: 1, bus_id: 2 }]);
  });

  test('no usable bus -> NO_FEASIBLE and no changes', () => {
    const s = seedSnapshot();
    s.buses = s.buses.map((b) => (b.bus_id === 1 ? b : { ...b, status: 'MAINTENANCE' }));
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, s);
    assert.deepEqual([r.status, r.reason, r.changes], ['NO_FEASIBLE', 'NO_REPLACEMENT_BUS', []]);
  });

  test('NFR-01: route with 50 trips and 20 buses is solved well under 1 second', () => {
    const trips = [];
    const buses = [];
    for (let b = 1; b <= 20; b++) buses.push({ bus_id: b, capacity: 40, status: 'ACTIVE' });
    for (let i = 0; i < 50; i++) {
      const bus = (i % 19) + 1; // bus 20 is the spare
      const startMin = 6 * 60 + Math.floor(i / 19) * 70 + (i % 19) * 3;
      const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      trips.push(trip(i + 1, bus, bus, (i % 3) + 1, hh(startMin), hh(startMin + 60), { booked_seats: 10 }));
    }
    const s = { trips, buses, drivers: [], platforms: [1, 2, 3, 4, 5, 6].map((platform_id) => ({ platform_id, status: 'ACTIVE' })), dependencies: [] };
    const t0 = performance.now();
    const r = solve({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' }, s);
    const ms = performance.now() - t0;
    assert.equal(r.status, 'FEASIBLE');
    assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
  });
});

describe('delay propagation (flowchart 2: dependency graph + BFS)', () => {
  test('trip 1 30 min late pushes trip 2 to 09:25 and trip 5 to 10:20; trip 2 moves to a free platform', () => {
    const r = solve({ event_id: 1, trip_id: 1, type: 'DELAY', delay_min: 30 }, seedSnapshot());
    assert.equal(r.status, 'FEASIBLE');
    assert.deepEqual(r.affected_trips, [1, 2, 5]);
    // Trip 2 at 09:25 on P2 would clash with trip 6 (09:30, P2): colouring picks P1.
    assert.deepEqual(r.changes, [
      { trip_id: 1, delay_min: 30 },
      { trip_id: 2, platform_id: 1, sched_dep: iso('09:25'), sched_arr: iso('10:10') },
      { trip_id: 5, sched_dep: iso('10:20'), sched_arr: iso('11:05') },
    ]);
  });

  test('a small delay absorbed by the turnaround moves nothing else', () => {
    const r = solve({ event_id: 1, trip_id: 1, type: 'DELAY', delay_min: 5 }, seedSnapshot());
    assert.deepEqual(r.changes, [{ trip_id: 1, delay_min: 5 }]);
    assert.deepEqual(r.affected_trips, [1]);
  });

  test('delay already recorded on the trip and no knock-on effect -> no changes', () => {
    const s = seedSnapshot();
    s.trips[0].delay_min = 5;
    const r = solve({ event_id: 1, trip_id: 1, type: 'DELAY', delay_min: null }, s);
    assert.deepEqual([r.status, r.changes], ['FEASIBLE', []]);
  });

  test('BFS visits each trip once in a diamond (1 -> 2, 1 -> 3, 2 -> 4, 3 -> 4)', () => {
    const s = {
      trips: [
        trip(1, 1, 1, null, '08:00', '09:00'),
        trip(2, 2, 2, null, '09:00', '10:00'),
        trip(3, 3, 3, null, '09:00', '10:00'),
        trip(4, 4, 4, null, '10:00', '11:00'),
      ],
      buses: [], drivers: [], platforms: [],
      dependencies: [[1, 2], [1, 3], [2, 4], [3, 4]].map(([p, n]) => ({ prev_trip_id: p, next_trip_id: n, min_turnaround_min: 0 })),
    };
    const tt = new Timetable(s);
    tt.trip(1).delay_min = 20;
    assert.deepEqual(propagateDelay(tt, 1), [2, 3, 4]);
    assert.equal(tt.trip(4).dep, Date.parse(at('10:20')));
  });

  test('unknown trip or bad delay -> NO_FEASIBLE', () => {
    assert.equal(solve({ trip_id: 99, type: 'DELAY', delay_min: 5 }, seedSnapshot()).reason, 'TRIP_NOT_IN_SNAPSHOT');
    assert.equal(solve({ trip_id: 1, type: 'DELAY', delay_min: -3 }, seedSnapshot()).reason, 'INVALID_DELAY');
    assert.equal(solve({ trip_id: 1, type: 'ROAD_BLOCK' }, seedSnapshot()).reason, 'UNKNOWN_EVENT_TYPE');
  });
});

describe('platform allocation (conflict graph colouring)', () => {
  // three trips departing 5 min apart all need different platforms
  const crowded = (platformCount) => ({
    trips: [trip(1, 1, 1, 1, '08:00', '09:00'), trip(2, 2, 2, 1, '08:05', '09:00'), trip(3, 3, 3, 1, '08:10', '09:00')],
    buses: [], drivers: [], dependencies: [],
    platforms: Array.from({ length: platformCount }, (_, i) => ({ platform_id: i + 1, status: 'ACTIVE' })),
  });

  test('overlapping trips get different platforms', () => {
    const tt = new Timetable(crowded(3));
    const r = allocatePlatforms(tt, [1, 2, 3]);
    assert.equal(r.ok, true);
    assert.equal(new Set([1, 2, 3].map((id) => tt.trip(id).platform_id)).size, 3);
    assert.deepEqual(detectConflicts(tt), []);
  });

  test('trips not being re-allocated keep their platform', () => {
    const tt = new Timetable(crowded(3));
    allocatePlatforms(tt, [2, 3]);
    assert.equal(tt.trip(1).platform_id, 1);
    assert.notEqual(tt.trip(2).platform_id, 1);
  });

  test('not enough platforms -> refused and nothing changed', () => {
    const tt = new Timetable(crowded(2));
    const r = allocatePlatforms(tt, [1, 2, 3]);
    assert.equal(r.ok, false);
    assert.deepEqual([1, 2, 3].map((id) => tt.trip(id).platform_id), [1, 1, 1]);
  });

  test('a platform under maintenance is never used', () => {
    const s = crowded(3);
    s.platforms[1].status = 'MAINTENANCE';
    const tt = new Timetable(s);
    assert.equal(allocatePlatforms(tt, [1, 2, 3]).ok, false);
  });
});

describe('createSolver', () => {
  test('loads the trip, asks for a window around it, then solves', async () => {
    const asked = [];
    const solveEvent = createSolver({
      getTrip: async () => ({ sched_dep: at('08:00'), sched_arr: at('08:45') }),
      getSnapshot: async (w) => { asked.push(w); return seedSnapshot(); },
    });
    const r = await solveEvent({ event_id: 1, trip_id: 1, type: 'BREAKDOWN' });
    assert.equal(r.status, 'FEASIBLE');
    assert.equal(asked[0].from.toISOString(), iso('02:00'));
    assert.equal(asked[0].to.toISOString(), new Date(Date.parse(at('08:45')) + 18 * 3_600_000).toISOString());
    const missing = createSolver({ getTrip: async () => null, getSnapshot: async () => { throw new Error('not called'); } });
    assert.equal((await missing({ trip_id: 99, type: 'DELAY' })).reason, 'TRIP_NOT_FOUND');
  });
});
