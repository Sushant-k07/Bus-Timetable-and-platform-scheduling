// platform-colouring.js (E1): platform allocation by conflict-graph colouring
// (handbook 4.18: "Assigns platforms so overlapping trips get different
// platforms").
// Graph: one node per trip; an edge joins two trips whose platform windows
// overlap (a trip holds its platform 15 min before departure, D4).
// Colours: the ACTIVE platforms. Adjacent trips must get different colours.

import { MINUTE, PLATFORM_OCCUPY_MIN, overlaps } from './timetable.js';

// platformWindow: [from, until) during which the trip holds its platform.
function platformWindow(tt, trip) {
  const dep = tt.start(trip);
  return [dep - PLATFORM_OCCUPY_MIN * MINUTE, dep];
}

// buildConflictGraph: neighbours (trips with overlapping platform windows)
// for every trip in `tripIds`. Trips are sorted by window start so each scan
// stops as soon as windows can no longer overlap.
export function buildConflictGraph(tt, tripIds) {
  const all = [...tt.trips.values()]
    .map((t) => ({ t, w: platformWindow(tt, t) }))
    .sort((a, b) => a.w[0] - b.w[0]);
  const graph = new Map();
  for (const id of tripIds) {
    const trip = tt.trip(id);
    const [from, until] = platformWindow(tt, trip);
    const neighbours = [];
    for (const { t, w } of all) {
      if (w[0] >= until) break;
      if (t.trip_id !== id && overlaps(from, until, w[0], w[1])) neighbours.push(t);
    }
    graph.set(id, neighbours);
  }
  return graph;
}

// allocatePlatforms: gives each trip in `tripIds` a platform no neighbour
// uses. All other trips keep their platform (they are "pre-coloured").
// Greedy colouring in Welsh-Powell order (most neighbours first): a trip
// keeps its current platform if still free, otherwise it gets the
// lowest-numbered free ACTIVE platform.
// Returns { ok: true, moved: [trip ids whose platform changed] } or
// { ok: false, trip_id } when some trip has no free platform; in that case
// the trips' platforms are left as they were.
export function allocatePlatforms(tt, tripIds) {
  const active = [...tt.platforms.values()]
    .filter((p) => p.status === 'ACTIVE')
    .map((p) => p.platform_id)
    .sort((a, b) => a - b);
  const graph = buildConflictGraph(tt, tripIds);
  const order = [...tripIds].sort((a, b) => graph.get(b).length - graph.get(a).length || a - b);

  const before = new Map(order.map((id) => [id, tt.trip(id).platform_id]));
  // Trips being coloured start uncoloured, so they don't block each other.
  for (const id of order) tt.trip(id).platform_id = null;

  for (const id of order) {
    const used = new Set(graph.get(id).map((n) => n.platform_id).filter((p) => p != null));
    const keep = before.get(id);
    const choice = keep != null && active.includes(keep) && !used.has(keep) ? keep : active.find((p) => !used.has(p));
    if (choice === undefined) {
      for (const [tid, p] of before) tt.trip(tid).platform_id = p;
      return { ok: false, trip_id: id };
    }
    tt.trip(id).platform_id = choice;
  }
  return { ok: true, moved: order.filter((id) => tt.trip(id).platform_id !== before.get(id)) };
}
