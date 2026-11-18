// timetable.js (E1): the in-memory working copy of a snapshot, with hash-map
// indexes (handbook 4.13 E1 "Resource index: hash maps: bus, driver, trip,
// platform").
// Times are kept as milliseconds so comparisons are simple and exact.

export const MINUTE = 60_000;

// A trip occupies its platform from this many minutes before departure until
// departure (decision D4; same value as E2's PLATFORM_OCCUPY_MIN).
export const PLATFORM_OCCUPY_MIN = 15;

// toMs: Date / ISO string / number -> milliseconds.
export function toMs(t) {
  return t instanceof Date ? t.getTime() : typeof t === 'number' ? t : Date.parse(t);
}

// overlaps: true when the half-open intervals [aStart, aEnd) and
// [bStart, bEnd) share any moment. Back-to-back (aEnd == bStart) is allowed,
// exactly like E2's exclusion constraints.
export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

// Timetable: trips of the snapshot plus lookup maps.
//   trips      Map trip_id -> working trip { trip_id, bus_id, driver_id,
//              platform_id, dep, arr, delay_min, booked_seats, ... }
//   buses, drivers, platforms   Map id -> row
//   edges      dependency edges from the trip_dependency table
// Each working trip remembers its original values, so the changes can be
// listed at the end.
export class Timetable {
  constructor(snapshot) {
    this.trips = new Map();
    for (const t of snapshot.trips) {
      const trip = {
        ...t,
        dep: toMs(t.sched_dep),
        arr: toMs(t.sched_arr),
        delay_min: t.delay_min ?? 0,
        booked_seats: t.booked_seats ?? 0,
      };
      trip.original = { bus_id: trip.bus_id, platform_id: trip.platform_id, dep: trip.dep, arr: trip.arr, delay_min: trip.delay_min };
      this.trips.set(t.trip_id, trip);
    }
    this.buses = new Map((snapshot.buses ?? []).map((b) => [b.bus_id, b]));
    this.drivers = new Map((snapshot.drivers ?? []).map((d) => [d.driver_id, d]));
    this.platforms = new Map((snapshot.platforms ?? []).map((p) => [p.platform_id, p]));
    this.edges = snapshot.dependencies ?? [];
  }

  // trip: the working trip with this id (undefined if not in the snapshot).
  trip(id) {
    return this.trips.get(id);
  }

  // start / end: when the trip holds its bus and driver.
  // delay_min is how far behind a RUNNING trip is (it comes from stop
  // check-ins, after departure), so it extends the end only: the trip still
  // left its platform at sched_dep, but keeps its bus and driver d minutes
  // longer. A trip that has to leave later is moved instead (dep/arr shift).
  start(trip) {
    return trip.dep;
  }

  end(trip) {
    return trip.arr + trip.delay_min * MINUTE;
  }

  // groupBy: hash map resource id -> its trips sorted by start time.
  // field is 'bus_id', 'driver_id' or 'platform_id'. O(n log n).
  groupBy(field) {
    const groups = new Map();
    for (const trip of this.trips.values()) {
      const id = trip[field];
      if (id == null) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(trip);
    }
    for (const list of groups.values()) list.sort((a, b) => this.start(a) - this.start(b) || a.trip_id - b.trip_id);
    return groups;
  }

  // shift: moves a trip later by `ms` (departure and arrival together).
  shift(trip, ms) {
    trip.dep += ms;
    trip.arr += ms;
  }

  // changes: one entry per trip that differs from the snapshot, in the shape
  // E2's commit_schedule expects. Only changed fields are included.
  changes() {
    const out = [];
    for (const t of [...this.trips.values()].sort((a, b) => a.trip_id - b.trip_id)) {
      const c = { trip_id: t.trip_id };
      if (t.bus_id !== t.original.bus_id) c.bus_id = t.bus_id;
      if (t.platform_id !== t.original.platform_id) c.platform_id = t.platform_id;
      if (t.dep !== t.original.dep) c.sched_dep = new Date(t.dep).toISOString();
      if (t.arr !== t.original.arr) c.sched_arr = new Date(t.arr).toISOString();
      if (t.delay_min !== t.original.delay_min) c.delay_min = t.delay_min;
      if (Object.keys(c).length > 1) out.push(c);
    }
    return out;
  }
}
