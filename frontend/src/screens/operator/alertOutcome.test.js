// Tests for the alert drawer logic (preview of dependent trips, before /
// after comparison). Run: cd frontend && npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dependentTrips, outcomeChain, previewChain, reasonText } from './alertOutcome.js';

const trip = (id, bus, hhmm, reg = `BUS-${bus}`, extra = {}) => ({
  trip_id: id, bus_id: bus, registration_no: reg, route_name: 'R1', status: 'SCHEDULED',
  sched_dep: `2026-11-20T${hhmm}:00+05:30`, ...extra,
});
const day = [trip(2, 1, '09:00'), trip(1, 1, '08:00'), trip(3, 2, '08:30'), trip(5, 1, '10:00'), trip(7, 1, '07:00'), trip(9, 1, '11:00', 'BUS-1', { status: 'CANCELLED' })];

test('dependent trips: the event trip and later trips of the same bus, in order', () => {
  assert.deepEqual(dependentTrips(1, day).map((t) => t.trip_id), [1, 2, 5]);
  assert.deepEqual(previewChain(1, day).map((x) => x.trip_id), [1, 2, 5]);
  assert.deepEqual(dependentTrips(99, day), []);
});

test('outcome: minutes slipped and new bus for each affected trip', () => {
  const after = [trip(1, 4, '08:00', 'BUS-4'), trip(2, 4, '09:25', 'BUS-4'), trip(5, 1, '10:00'), trip(3, 2, '08:30')];
  const chain = outcomeChain(day, after, [1, 2]);
  assert.deepEqual(chain.map((x) => [x.trip_id, x.minutes, x.busFrom, x.busTo]), [[1, 0, 'BUS-1', 'BUS-4'], [2, 25, 'BUS-1', 'BUS-4']]);
});

test('reasons read as sentences', () => {
  assert.match(reasonText('NO_REPLACEMENT_BUS'), /No free bus/);
  assert.match(reasonText(null), /No automatic solution/);
});

test('the delayed trip itself slips by its added delay_min', () => {
  const before = [trip(3, 2, '08:30', 'BUS-2', { delay_min: 0 }), trip(6, 2, '09:30', 'BUS-2', { delay_min: 0 })];
  const after = [trip(3, 2, '08:30', 'BUS-2', { delay_min: 30 }), trip(6, 2, '09:55', 'BUS-2', { delay_min: 0 })];
  assert.deepEqual(outcomeChain(before, after, [3, 6]).map((x) => [x.trip_id, x.minutes]), [[3, 30], [6, 25]]);
});
