// conflicts.js (E1): conflict detection and the schedule validator
// (handbook 4.18: "Hash map lookup + interval overlap detection";
// 4.13: "Schedule validator: 0 constraint violations").

import { MINUTE, PLATFORM_OCCUPY_MIN, overlaps } from './timetable.js';

// sweep: for one resource's trips (sorted by start), reports every pair whose
// intervals overlap. Because the list is sorted, the inner loop stops at the
// first trip that starts after trip i has ended, so this is O(n + conflicts).
function sweep(list, startOf, endOf, report) {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && startOf(list[j]) < endOf(list[i]); j++) {
      if (overlaps(startOf(list[i]), endOf(list[i]), startOf(list[j]), endOf(list[j]))) report(list[i], list[j]);
    }
  }
}

// detectConflicts: lists every constraint violation in the timetable.
//   BUS_OVERLAP / DRIVER_OVERLAP  same bus or driver on two trips at once
//   PLATFORM_OVERLAP              same platform within 15 min of departure (D4)
//   TURNAROUND                    a dependency edge's min_turnaround_min broken
//   RESOURCE_UNAVAILABLE          bus / driver / platform not ACTIVE
//   INVALID_TIME                  arrival not after departure
// options.only: a Set of trip ids; when given, only violations involving at
// least one of those trips are reported. Why: when checking a candidate we
// care about what the candidate changed, not old problems elsewhere.
export function detectConflicts(tt, { only = null } = {}) {
  const violations = [];
  const relevant = (...trips) => !only || trips.some((t) => only.has(t.trip_id));
  const add = (type, trips, extra = {}) => {
    if (relevant(...trips)) violations.push({ type, trip_ids: trips.map((t) => t.trip_id), ...extra });
  };

  const start = (t) => tt.start(t);
  const end = (t) => tt.end(t);
  for (const [bus_id, list] of tt.groupBy('bus_id')) {
    sweep(list, start, end, (a, b) => add('BUS_OVERLAP', [a, b], { bus_id }));
  }
  for (const [driver_id, list] of tt.groupBy('driver_id')) {
    sweep(list, start, end, (a, b) => add('DRIVER_OVERLAP', [a, b], { driver_id }));
  }
  const platformFrom = (t) => tt.start(t) - PLATFORM_OCCUPY_MIN * MINUTE;
  for (const [platform_id, list] of tt.groupBy('platform_id')) {
    sweep(list, platformFrom, start, (a, b) => add('PLATFORM_OVERLAP', [a, b], { platform_id }));
  }

  for (const e of tt.edges) {
    const u = tt.trip(e.prev_trip_id);
    const v = tt.trip(e.next_trip_id);
    if (u && v && tt.start(v) < tt.end(u) + e.min_turnaround_min * MINUTE) {
      add('TURNAROUND', [u, v], { min_turnaround_min: e.min_turnaround_min });
    }
  }

  for (const t of tt.trips.values()) {
    if (t.arr <= t.dep) add('INVALID_TIME', [t]);
    const bus = tt.buses.get(t.bus_id);
    if (bus && bus.status !== 'ACTIVE') add('RESOURCE_UNAVAILABLE', [t], { bus_id: t.bus_id });
    const driver = tt.drivers.get(t.driver_id);
    if (driver && driver.status !== 'ACTIVE') add('RESOURCE_UNAVAILABLE', [t], { driver_id: t.driver_id });
    const platform = tt.platforms.get(t.platform_id);
    if (platform && platform.status !== 'ACTIVE') add('RESOURCE_UNAVAILABLE', [t], { platform_id: t.platform_id });
  }
  return violations;
}

// validateSchedule: the validator from the E1 architecture diagram. A
// schedule is valid only with 0 violations.
export function validateSchedule(tt, options) {
  const violations = detectConflicts(tt, options);
  return { valid: violations.length === 0, violations };
}
