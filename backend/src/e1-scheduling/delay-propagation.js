// delay-propagation.js (E1): pushes later trips back when a trip runs late
// (handbook 4.18 flowchart 2, decision D13). Trip dependency graph + BFS:
// each trip is visited at most once, O(V + E).

import { MINUTE } from './timetable.js';

// buildDependents: adjacency list trip_id -> [{ trip, turnaround_min }].
// Edges come from two places:
//   1. the trip_dependency table, with its min_turnaround_min;
//   2. "same bus, driver ... next trip" (flowchart 2): the next trip, in
//      planned order, that uses the same bus or the same driver. These need
//      no extra gap (0 min turnaround, i.e. just no overlap) unless the table
//      already has an edge for that pair.
// Platform neighbours are not edges: a platform clash is solved by moving
// the trip to another platform (graph colouring), not by delaying it.
export function buildDependents(tt) {
  const adj = new Map();
  const turnaround = new Map(); // "u>v" -> minutes (largest wins)
  const addEdge = (u, v, min) => {
    const key = `${u}>${v}`;
    if (turnaround.has(key)) {
      turnaround.set(key, Math.max(turnaround.get(key), min));
      return;
    }
    turnaround.set(key, min);
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u).push(v);
  };

  for (const e of tt.edges) {
    if (tt.trip(e.prev_trip_id) && tt.trip(e.next_trip_id)) addEdge(e.prev_trip_id, e.next_trip_id, e.min_turnaround_min);
  }
  for (const field of ['bus_id', 'driver_id']) {
    const groups = new Map();
    for (const t of tt.trips.values()) {
      if (t[field] == null) continue;
      if (!groups.has(t[field])) groups.set(t[field], []);
      groups.get(t[field]).push(t);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => a.original.dep - b.original.dep || a.trip_id - b.trip_id);
      for (let i = 0; i + 1 < list.length; i++) addEdge(list[i].trip_id, list[i + 1].trip_id, 0);
    }
  }

  const result = new Map();
  for (const [u, vs] of adj) {
    result.set(u, vs.map((v) => ({ trip: tt.trip(v), turnaround_min: turnaround.get(`${u}>${v}`) })));
  }
  return result;
}

// propagateDelay: BFS from the late trip (flowchart 2).
//   queue = [T], visited = {T}
//   for each dependent v of u not yet visited:
//     new_start = max(start(v), end(u) + turnaround)
//     if new_start > start(v): move v to new_start, mark affected, enqueue
// The root trip must already carry its delay (delay_min or new times).
// Moves trips inside `tt` and returns the ids of the trips it moved, in
// the order they were reached.
export function propagateDelay(tt, rootTripId) {
  const dependents = buildDependents(tt);
  const queue = [rootTripId];
  const visited = new Set([rootTripId]);
  const affected = [];
  for (let head = 0; head < queue.length; head++) {
    const u = tt.trip(queue[head]);
    for (const { trip: v, turnaround_min } of dependents.get(u.trip_id) ?? []) {
      if (visited.has(v.trip_id)) continue;
      const newStart = Math.max(tt.start(v), tt.end(u) + turnaround_min * MINUTE);
      if (newStart > tt.start(v)) {
        tt.shift(v, newStart - tt.start(v));
        affected.push(v.trip_id);
        visited.add(v.trip_id);
        queue.push(v.trip_id);
      }
    }
  }
  return affected;
}
