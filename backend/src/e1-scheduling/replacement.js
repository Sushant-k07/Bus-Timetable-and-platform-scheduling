// replacement.js (E1): replacement-bus search (handbook 4.18 flowchart 1).
//   lookup affected trips by bus id (hash map)
//   for each affected trip: generate candidate buses, filter by constraints
//   (interval overlap), push survivors into a min-heap keyed by disruption
//   cost, pop the best (greedy), validate; if validation fails pop the next.
//   Heap empty -> NO_FEASIBLE.

import { MINUTE, overlaps } from './timetable.js';
import { MinHeap } from './min-heap.js';
import { propagateDelay } from './delay-propagation.js';
import { allocatePlatforms } from './platform-colouring.js';
import { detectConflicts } from './conflicts.js';

// Extra cost when the replacement bus has fewer seats than are already
// booked on the trip (decision D4).
export const SMALL_BUS_PENALTY = 10;

// disruptionCost: D4 rule = minutes the trip would start late
// + 10 if the bus has fewer seats than are already booked.
export function disruptionCost(lateMin, capacity, bookedSeats) {
  return lateMin + (capacity < bookedSeats ? SMALL_BUS_PENALTY : 0);
}

// earliestFreeStart: the first moment >= wanted at which `busTrips` (sorted
// by start) leave a gap of `duration`. This is the interval overlap check:
// whenever the trip would overlap one of the bus's trips, try again right
// after that trip ends.
export function earliestFreeStart(tt, busTrips, wanted, duration) {
  let s = wanted;
  for (const other of busTrips) {
    if (tt.start(other) >= s + duration) break;
    if (overlaps(s, s + duration, tt.start(other), tt.end(other))) s = tt.end(other);
  }
  return s;
}

// candidatesFor: every usable bus for `trip`, with its cost.
// Constraint filter: bus must be ACTIVE and not the broken bus; timing is
// handled by starting the trip late if the bus is busy. Capacity is a cost,
// not a filter (D4); the driver stays the same (D4: breakdown replaces the
// bus only). Ties go to the earlier start, then the lower bus id, so the
// result is always the same for the same input.
export function candidatesFor(tt, trip, brokenBusId) {
  const byBus = tt.groupBy('bus_id');
  const heap = new MinHeap((a, b) => (a.cost - b.cost || a.late_min - b.late_min || a.bus_id - b.bus_id) < 0);
  const duration = tt.end(trip) - tt.start(trip);
  for (const bus of tt.buses.values()) {
    if (bus.bus_id === brokenBusId || bus.status !== 'ACTIVE') continue;
    const busTrips = (byBus.get(bus.bus_id) ?? []).filter((t) => t.trip_id !== trip.trip_id);
    const start = earliestFreeStart(tt, busTrips, tt.start(trip), duration);
    const late_min = Math.round((start - tt.start(trip)) / MINUTE);
    heap.push({ bus_id: bus.bus_id, late_min, cost: disruptionCost(late_min, bus.capacity, trip.booked_seats) });
  }
  return heap;
}

// saveState / restoreState: remember and put back the movable fields of all
// trips, so a rejected candidate leaves no trace.
function saveState(tt) {
  return new Map([...tt.trips.values()].map((t) => [t.trip_id, { bus_id: t.bus_id, platform_id: t.platform_id, dep: t.dep, arr: t.arr }]));
}
function restoreState(tt, saved) {
  for (const [id, s] of saved) Object.assign(tt.trip(id), s);
}

// applyAndCheck: puts a change into effect and checks it:
//   1. propagate the delay to dependent trips (BFS),
//   2. move clashing trips to free platforms (graph colouring),
//   3. validate everything that moved (0 violations required).
// Returns { valid, moved, violations }. The caller restores state on failure.
export function applyAndCheck(tt, rootTripId) {
  const moved = propagateDelay(tt, rootTripId);
  const touched = new Set([rootTripId, ...moved]);
  const clashing = new Set(
    detectConflicts(tt, { only: touched })
      .filter((v) => v.type === 'PLATFORM_OVERLAP')
      .flatMap((v) => v.trip_ids)
      .filter((id) => touched.has(id)),
  );
  if (clashing.size > 0) {
    const colour = allocatePlatforms(tt, [...clashing]);
    if (!colour.ok) return { valid: false, moved, violations: [{ type: 'NO_FREE_PLATFORM', trip_ids: [colour.trip_id] }] };
  }
  const violations = detectConflicts(tt, { only: touched });
  return { valid: violations.length === 0, moved, violations };
}

// replaceBus: flowchart 1 for a broken bus. Affected trips = the broken trip
// and the later trips of the same bus (hash map lookup by bus id). Each gets
// the cheapest candidate that passes validation. All or nothing: if one
// affected trip has no valid candidate the answer is NO_FEASIBLE.
// Returns { status, affected_trips, assignments, violations? }.
export function replaceBus(tt, brokenTripId) {
  const broken = tt.trip(brokenTripId);
  const brokenBusId = broken.bus_id;
  const affected = (tt.groupBy('bus_id').get(brokenBusId) ?? [])
    .filter((t) => t.original.dep >= broken.original.dep)
    .sort((a, b) => a.original.dep - b.original.dep || a.trip_id - b.trip_id);

  const touched = new Set();
  const assignments = [];
  for (const trip of affected) {
    if (trip.bus_id !== brokenBusId) continue; // already handled
    const heap = candidatesFor(tt, trip, brokenBusId);
    let lastViolations = [];
    let done = false;
    while (heap.size > 0 && !done) {
      const c = heap.pop();
      const saved = saveState(tt);
      trip.bus_id = c.bus_id;
      if (c.late_min > 0) tt.shift(trip, c.late_min * MINUTE);
      const check = applyAndCheck(tt, trip.trip_id);
      if (check.valid) {
        assignments.push({ trip_id: trip.trip_id, bus_id: c.bus_id, late_min: c.late_min, cost: c.cost });
        [trip.trip_id, ...check.moved].forEach((id) => touched.add(id));
        done = true;
      } else {
        restoreState(tt, saved);
        lastViolations = check.violations;
      }
    }
    if (!done) {
      return { status: 'NO_FEASIBLE', affected_trips: affected.map((t) => t.trip_id), assignments: [], violations: lastViolations };
    }
  }
  return { status: 'FEASIBLE', affected_trips: [...touched].sort((a, b) => a - b), assignments };
}
