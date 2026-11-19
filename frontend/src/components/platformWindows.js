// platformWindows.js: platform-occupancy logic for the operator's timeline.
// A trip occupies its platform from 15 minutes before sched_dep until
// sched_dep (decision D4); two windows on one platform that overlap are a
// conflict. Same rule as the database check (|dep difference| < 15 min).

export const OCCUPY_MIN = 15;
const HOUR = 3600000;

// platformWindows: groups trips by platform and marks conflicts.
//   trips: [{ trip_id, platform_code, sched_dep, status, route_name? }]
// Cancelled trips and trips without a platform are left out.
// Returns { platforms: [{ code, items: [{ trip_id, start, end, conflict, ...trip }] }],
//           start, end }  (start / end = whole hours around all windows)
export function platformWindows(trips, occupyMin = OCCUPY_MIN) {
  const byCode = new Map();
  for (const t of trips) {
    if (!t.platform_code || t.status === 'CANCELLED') continue;
    const end = new Date(t.sched_dep).getTime();
    const item = { ...t, start: end - occupyMin * 60000, end, conflict: false };
    if (!byCode.has(t.platform_code)) byCode.set(t.platform_code, []);
    byCode.get(t.platform_code).push(item);
  }
  const platforms = [...byCode.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([code, items]) => {
      items.sort((a, b) => a.start - b.start);
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length && items[j].start < items[i].end; j++) {
          items[i].conflict = true;
          items[j].conflict = true;
        }
      }
      return { code, items };
    });
  const all = platforms.flatMap((p) => p.items);
  if (all.length === 0) return { platforms, start: null, end: null };
  const start = Math.floor(Math.min(...all.map((x) => x.start)) / HOUR) * HOUR;
  const end = Math.ceil(Math.max(...all.map((x) => x.end)) / HOUR) * HOUR;
  return { platforms, start, end: end === start ? start + HOUR : end };
}

// hourTicks: the whole hours between start and end (for the time axis).
export function hourTicks(start, end) {
  const ticks = [];
  for (let t = start; t <= end; t += HOUR) ticks.push(t);
  return ticks;
}
