// Tests for the UI logic that runs without a browser: seat layout and
// states, status chips, route progress / next check-in, platform windows
// and conflicts, duration and money formatting. Run: cd frontend && npm test

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freeCount, seatGroups, seatLayout, seatView } from './seatState.js';
import { chipFor, humanize } from './statusChip.js';
import { laterCheck, nextCheckIn, routeProgress } from './routeProgress.js';
import { hourTicks, platformWindows } from './platformWindows.js';
import { duration, money } from '../lib/format.js';

const seats = (n, booked = []) => Array.from({ length: n }, (_, i) => ({ seat_no: i + 1, status: booked.includes(i + 1) ? 'BOOKED' : 'FREE' }));

describe('seat map', () => {
  test('40 seats: 10 rows of 2 + aisle + 2, in seat order', () => {
    const rows = seatLayout(seats(40).reverse());
    assert.equal(rows.length, 10);
    assert.deepEqual(rows[0].left.map((s) => s.seat_no), [1, 2]);
    assert.deepEqual(rows[0].right.map((s) => s.seat_no), [3, 4]);
    assert.ok(rows.every((r) => !r.bench));
  });
  test('50 seats: the 2 left over join the last row as a back bench of 6', () => {
    const rows = seatLayout(seats(50));
    assert.equal(rows.length, 12);
    assert.deepEqual(rows.at(-1).bench.map((s) => s.seat_no), [45, 46, 47, 48, 49, 50]);
  });
  test('seat states: booked wins, picked is selected, else available', () => {
    assert.equal(seatView({ seat_no: 3, status: 'BOOKED' }, 3), 'booked');
    assert.equal(seatView({ seat_no: 3, status: 'FREE' }, 3), 'selected');
    assert.equal(seatView({ seat_no: 4, status: 'FREE' }, 3), 'available');
    assert.equal(freeCount(seats(10, [1, 2])), 8);
  });
});

describe('status chips', () => {
  test('every status has a tone, an icon and words (never colour alone)', () => {
    for (const s of ['SCHEDULED', 'RUNNING', 'DELAYED', 'BREAKDOWN', 'CANCELLED', 'COMPLETED', 'CONFIRMED', 'ON_SPOT']) {
      const c = chipFor(s);
      assert.ok(c.tone && c.icon && c.label, s);
    }
    assert.equal(chipFor('BREAKDOWN').tone, 'danger');
    assert.equal(chipFor('CONFIRMED').tone, 'ok');
  });
  test('delay minutes are part of the label', () => {
    assert.equal(chipFor('DELAYED', 12).label, 'Delayed +12 min');
    assert.equal(chipFor('RUNNING', 3).label, 'Running +3 min');
    assert.equal(chipFor('SCHEDULED', 5).label, 'Scheduled');
  });
  test('unknown statuses read as words', () => {
    assert.deepEqual([chipFor('ROAD_BLOCK').tone, chipFor('ROAD_BLOCK').label], ['neutral', 'Road block']);
    assert.equal(humanize('ON_LEAVE'), 'On leave');
  });
});

describe('route progress and next check-in', () => {
  const stops = [1, 2, 3].map((id) => ({ stop_id: id, stop_name: `S${id}` }));
  test('before any check-in: next stop is the first, action is depart stop 1', () => {
    const p = routeProgress(stops, null);
    assert.deepEqual([p.busStop, p.next, p.stopState(0)], [-1, 0, 'next']);
    assert.deepEqual(nextCheckIn(stops, null), { stop: stops[0], event: 'DEPARTED' });
  });
  test('departed stop 1: bus between 1 and 2, next action arrive at 2', () => {
    const check = { stop_id: 1, event: 'DEPARTED' };
    const p = routeProgress(stops, check);
    assert.deepEqual([p.busStop, p.moving, p.next, p.stopState(0), p.stopState(1)], [0, true, 1, 'passed', 'next']);
    assert.deepEqual(nextCheckIn(stops, check), { stop: stops[1], event: 'ARRIVED' });
  });
  test('arrived at a middle stop: it is current, next action depart it', () => {
    const check = { stop_id: 2, event: 'ARRIVED' };
    assert.equal(routeProgress(stops, check).stopState(1), 'current');
    assert.deepEqual(nextCheckIn(stops, check), { stop: stops[1], event: 'DEPARTED' });
  });
  test('arrived at the last stop: nothing left to do', () => {
    const check = { stop_id: 3, event: 'ARRIVED' };
    assert.equal(nextCheckIn(stops, check), null);
    assert.equal(routeProgress(stops, check).next, null);
  });
  test('a queued check-in further along wins over the server\'s older one', () => {
    const server = { stop_id: 1, event: 'DEPARTED' };
    const queued = { stop_id: 2, event: 'ARRIVED' };
    assert.equal(laterCheck(stops, server, queued), queued);
    assert.equal(laterCheck(stops, queued, server), queued);
  });
});

describe('platform timeline', () => {
  const t = (id, pf, hhmm, status = 'SCHEDULED') => ({ trip_id: id, platform_code: pf, sched_dep: `2026-11-20T${hhmm}:00+05:30`, status });
  test('window = 15 min before departure until departure; overlaps flagged', () => {
    const { platforms, start, end } = platformWindows([t(1, 'P1', '08:00'), t(3, 'P1', '08:10'), t(5, 'P1', '08:30'), t(2, 'P2', '09:00')]);
    const p1 = platforms.find((p) => p.code === 'P1').items;
    assert.deepEqual(p1.map((x) => [x.trip_id, x.conflict]), [[1, true], [3, true], [5, false]]);
    assert.equal(p1[0].end - p1[0].start, 15 * 60000);
    assert.equal(new Date(start).toISOString(), '2026-11-20T02:00:00.000Z'); // 07:30 IST
    assert.equal(new Date(end).toISOString(), '2026-11-20T04:00:00.000Z');   // 09:30 IST
    assert.equal(hourTicks(start, end).length, 3);
  });
  test('exactly 15 min apart is not a conflict (same rule as the database)', () => {
    const { platforms } = platformWindows([t(1, 'P1', '08:00'), t(2, 'P1', '08:15')]);
    assert.ok(platforms[0].items.every((x) => !x.conflict));
  });
  test('cancelled trips and trips without a platform are left out', () => {
    const { platforms } = platformWindows([t(1, 'P1', '08:00', 'CANCELLED'), t(2, null, '08:05')]);
    assert.equal(platforms.length, 0);
  });
});

describe('formatting', () => {
  test('duration and fares', () => {
    assert.equal(duration('2026-11-20T02:30:00Z', '2026-11-20T03:15:00Z'), '45 min');
    assert.equal(duration('2026-11-20T02:30:00Z', '2026-11-20T03:35:00Z'), '1 h 05 min');
    assert.equal(money('35.00'), '₹35');
    assert.equal(money(42.5), '₹42.50');
  });
});

describe('seat groups for search results', () => {
  test('40 seats: 20 window + 20 aisle; booked seats are not free', () => {
    const g = seatGroups(seats(40, [1, 2, 4]));
    assert.deepEqual(g.map((x) => [x.key, x.free, x.total]), [['window', 18, 20], ['aisle', 19, 20]]);
  });
  test('50 seats: the back bench of 6 is its own group', () => {
    const g = seatGroups(seats(50));
    assert.deepEqual(g.map((x) => [x.key, x.total]), [['window', 22], ['aisle', 22], ['bench', 6]]);
  });
});
