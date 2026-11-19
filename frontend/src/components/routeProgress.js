// routeProgress.js: where the bus is on its route, from the last stop
// check-in (no GPS, handbook 4.14). Shared by the route line and the
// conductor's "Check in at stop" button.

// position: a number that grows along the route: stop i ARRIVED = 2i,
// stop i DEPARTED = 2i + 1. -1 = no check-in yet (bus at the depot).
export function position(stops, check) {
  if (!check) return -1;
  const i = stops.findIndex((s) => s.stop_id === check.stop_id);
  if (i < 0) return -1;
  return 2 * i + (check.event === 'DEPARTED' ? 1 : 0);
}

// routeProgress: for drawing the route line.
//   busStop  index of the stop the bus is at or just left (-1 before start)
//   moving   true when it has DEPARTED busStop (marker drawn after it)
//   next     index of the next stop to reach (null when the trip is done)
//   stopState(i) 'passed' | 'current' | 'next' | 'upcoming'
export function routeProgress(stops, check) {
  const pos = position(stops, check);
  const busStop = pos < 0 ? -1 : Math.floor(pos / 2);
  const moving = pos >= 0 && pos % 2 === 1;
  const atEnd = busStop === stops.length - 1;
  const next = pos < 0 ? 0 : moving ? busStop + 1 : atEnd ? null : busStop + 1;
  const stopState = (i) => {
    if (i < busStop || (i === busStop && moving)) return 'passed';
    if (i === busStop) return 'current';
    if (i === next) return 'next';
    return 'upcoming';
  };
  return { busStop, moving, next, stopState };
}

// nextCheckIn: the action the conductor's big button offers next:
// depart the first stop, then arrive / depart each middle stop, then arrive
// at the last stop. null when the trip has reached its last stop.
export function nextCheckIn(stops, check) {
  const pos = position(stops, check);
  const lastPos = 2 * (stops.length - 1); // ARRIVED at the last stop
  const p = pos < 0 ? 1 : pos + 1;        // first action: DEPARTED stop 0
  if (p > lastPos) return null;
  const i = Math.floor(p / 2);
  return { stop: stops[i], event: p % 2 === 1 ? 'DEPARTED' : 'ARRIVED' };
}

// laterCheck: of two check-ins, the one further along the route (used to
// combine the server's last check-in with one still queued on the phone).
export function laterCheck(stops, a, b) {
  return position(stops, b) > position(stops, a) ? b : a;
}
