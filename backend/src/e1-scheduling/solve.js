// solve.js (E1): the E3 -> E1 entry point (handbook 4.19):
//   solve({ event_id, trip_id, type, delay_min })
//     -> { status: FEASIBLE | NO_FEASIBLE, changes[], affected_trips[] }
// E1 works only on the snapshot E2 provides and returns only the changes;
// E3 then locks the resources and E2 commits (handbook 4.12, 4.20).

import { Timetable, toMs } from './timetable.js';
import { replaceBus, applyAndCheck } from './replacement.js';

const HOUR = 3_600_000;

// noFeasible: the "operator must step in" answer, with a reason.
function noFeasible(reason, extra = {}) {
  return { status: 'NO_FEASIBLE', changes: [], affected_trips: [], reason, ...extra };
}

// solveDelay: trip T runs d minutes late (flowchart 2). T keeps its
// timetable and records delay_min = d; dependent trips are moved later by
// BFS; platform clashes are fixed by colouring; the result is validated.
// d comes from the event, or else from the trip's current delay_min.
function solveDelay(tt, trip, event) {
  const d = event.delay_min ?? trip.delay_min;
  if (!Number.isInteger(d) || d < 0) return noFeasible('INVALID_DELAY');
  trip.delay_min = d;
  const check = applyAndCheck(tt, trip.trip_id);
  if (!check.valid) return noFeasible('VALIDATION_FAILED', { violations: check.violations });
  return {
    status: 'FEASIBLE',
    changes: tt.changes(),
    affected_trips: [trip.trip_id, ...check.moved],
  };
}

// solve: pure function. event = { event_id, trip_id, type, delay_min };
// snapshot = what E2's getSnapshot returns. Never touches the database.
export function solve(event, snapshot) {
  const tt = new Timetable(snapshot);
  const trip = tt.trip(event.trip_id);
  if (!trip) return noFeasible('TRIP_NOT_IN_SNAPSHOT');

  if (event.type === 'DELAY') return solveDelay(tt, trip, event);
  if (event.type === 'BREAKDOWN') {
    const r = replaceBus(tt, trip.trip_id);
    if (r.status !== 'FEASIBLE') return noFeasible('NO_REPLACEMENT_BUS', { affected_trips: r.affected_trips, violations: r.violations });
    return { status: 'FEASIBLE', changes: tt.changes(), affected_trips: r.affected_trips, assignments: r.assignments };
  }
  return noFeasible('UNKNOWN_EVENT_TYPE');
}

// createSolver: builds the async solve(event) that E3 calls. It asks E2
// (through the two functions passed in) for the trip and for a snapshot of
// the time window around it, then runs the pure solve().
// Why passed in: E1 stays free of database code; whoever starts the server
// connects E2 to E1 here (E2 -> E1 snapshot, handbook 4.12 (5)).
//   getTrip(trip_id)        -> { sched_dep, sched_arr } or null
//   getSnapshot({from, to}) -> snapshot
//   hoursBefore / hoursAfter: size of the window around the trip
export function createSolver({ getTrip, getSnapshot, hoursBefore = 6, hoursAfter = 18 }) {
  return async function solveEvent(event) {
    const trip = await getTrip(event.trip_id);
    if (!trip) return noFeasible('TRIP_NOT_FOUND');
    const from = new Date(toMs(trip.sched_dep) - hoursBefore * HOUR);
    const to = new Date(toMs(trip.sched_arr) + hoursAfter * HOUR);
    return solve(event, await getSnapshot({ from, to }));
  };
}
