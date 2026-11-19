// alertOutcome.js: logic behind the alert drawer, kept apart for testing.
// The API has no "preview" call: E1 only runs when the operator approves.
// So before approval the drawer shows which trips MAY move (the event's
// trip and the later trips of the same bus, which depend on it), and after
// approval it compares the trips before and after to show what DID move.

import { fmtTime } from '../../lib/format.js';

const byDep = (a, b) => new Date(a.sched_dep) - new Date(b.sched_dep);

// dependentTrips: the event's trip plus later trips on the same bus that day.
export function dependentTrips(tripId, trips) {
  const t0 = trips.find((t) => t.trip_id === tripId);
  if (!t0) return [];
  return trips
    .filter((t) => t.bus_id === t0.bus_id && new Date(t.sched_dep) >= new Date(t0.sched_dep) && t.status !== 'CANCELLED')
    .sort(byDep);
}

// previewChain: DelayChain items for the "may change" view.
export function previewChain(tripId, trips) {
  return dependentTrips(tripId, trips).map((t) => ({ trip_id: t.trip_id, label: `${fmtTime(t.sched_dep)} · ${t.registration_no}` }));
}

// outcomeChain: DelayChain items for the trips the decision changed:
// minutes each trip slipped (moved departure + any added delay_min, since the
// delayed trip itself keeps its departure and carries the delay) and the
// bus before / after.
//   before, after: trip lists (dashboard trips) from before and after approval
//   affected: trip ids from the disruption.updated message
export function outcomeChain(before, after, affected) {
  const old = new Map(before.map((t) => [t.trip_id, t]));
  return after
    .filter((t) => affected.includes(t.trip_id) && old.has(t.trip_id))
    .sort(byDep)
    .map((t) => {
      const b = old.get(t.trip_id);
      return {
        trip_id: t.trip_id,
        label: `${fmtTime(t.sched_dep)} · ${t.route_name}`,
        minutes: Math.round((new Date(t.sched_dep) - new Date(b.sched_dep)) / 60000) + ((t.delay_min ?? 0) - (b.delay_min ?? 0)),
        busFrom: b.registration_no,
        busTo: t.registration_no,
      };
    });
}

// REASONS: plain words for E1's NO_FEASIBLE reasons.
const REASONS = {
  NO_REPLACEMENT_BUS: 'No free bus with enough seats is available for these trips.',
  NO_FREE_PLATFORM: 'No free platform is available for a moved trip.',
};

// reasonText: why no automatic solution was found.
export function reasonText(reason) {
  return REASONS[reason] ?? (reason ? `No automatic solution (${reason}).` : 'No automatic solution was found.');
}
