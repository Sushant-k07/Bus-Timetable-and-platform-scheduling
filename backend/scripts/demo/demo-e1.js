// demo-e1.js: shows E1 (Trip Scheduling and Route Optimization Engine,
// owner Siddalingesh Halyal) working on the real sample timetable.
// Run: cd backend && npm run demo:e1
// E1 is pure: it reads a snapshot from E2 and only RETURNS changes; nothing
// is written to the database here.

import { performance } from 'node:perf_hooks';
import { Timetable, detectConflicts, candidatesFor, solve, allocatePlatforms } from '../../src/e1-scheduling/index.js';
import * as e2 from '../../src/e2-database/index.js';
import { DAY, bad, finish, fmt, line, note, ok, prepare, step, table, title, yellow } from './common.js';

title('E1  Trip Scheduling and Route Optimization Engine  (Siddalingesh Halyal)');
await prepare();
const snap = await e2.getSnapshot(DAY);

const reg = (id) => snap.buses.find((b) => b.bus_id === id)?.registration_no ?? `bus ${id}`;
const pf = (id) => snap.platforms.find((p) => p.platform_id === id)?.platform_code ?? '-';
const driver = (id) => snap.drivers.find((d) => d.driver_id === id)?.name ?? `driver ${id}`;
const copy = () => structuredClone(snap);

// showViolations: prints what detectConflicts found.
function showViolations(list) {
  if (list.length === 0) return ok('0 conflicts');
  for (const v of list) {
    const what = v.bus_id ? `bus ${reg(v.bus_id)}` : v.driver_id ? `driver ${driver(v.driver_id)}` : v.platform_id ? `platform ${pf(v.platform_id)}` : '';
    bad(`${v.type.padEnd(16)} trips ${v.trip_ids.join(' and ')}  ${what}`);
  }
}

step(0, 'The timetable E2 hands to E1 (20 Nov 2026)');
table(['Trip', 'Time', 'Bus', 'Driver', 'Platform', 'Booked'],
  snap.trips.map((t) => [t.trip_id, `${fmt(t.sched_dep)}-${fmt(t.sched_arr)}`, reg(t.bus_id), driver(t.driver_id), pf(t.platform_id), t.booked_seats]));

step(1, 'Conflict detection (hash maps per bus / driver / platform + interval overlap)');
line('Real timetable:');
showViolations(detectConflicts(new Timetable(snap)));
const broken = copy();
const t4 = broken.trips.find((t) => t.trip_id === 4);
const t3 = broken.trips.find((t) => t.trip_id === 3);
t4.bus_id = t3.bus_id;
line(`Now put trip 4 (${fmt(t4.sched_dep)}-${fmt(t4.sched_arr)}) on trip 3's bus ${reg(t3.bus_id)} (trip 3 runs ${fmt(t3.sched_dep)}-${fmt(t3.sched_arr)}):`);
showViolations(detectConflicts(new Timetable(broken)));

step(2, 'Replacement candidates for trip 1 if its bus breaks down (constraint filter + MIN-HEAP)');
const tt = new Timetable(snap);
const trip1 = tt.trip(1);
const heap = candidatesFor(tt, trip1, trip1.bus_id);
note(`cost = minutes the trip would start late + 10 if the bus has fewer seats than the ${trip1.booked_seats} booked (D4)`);
const order = [];
while (heap.size > 0) order.push(heap.pop());
table(['Pops out', 'Bus', 'Seats', 'Late by', 'Cost'],
  order.map((c, i) => [`#${i + 1}`, reg(c.bus_id), snap.buses.find((b) => b.bus_id === c.bus_id).capacity, `${c.late_min} min`, c.cost]));

step(3, `Breakdown of ${reg(trip1.bus_id)} on trip 1 (flowchart 1: filter + min-heap + GREEDY)`);
let t0 = performance.now();
const repl = solve({ type: 'BREAKDOWN', trip_id: 1 }, snap);
let ms = (performance.now() - t0).toFixed(1);
line(`Result: ${repl.status} in ${ms} ms (NFR-01 limit: 5000 ms). Affected trips: ${repl.affected_trips.join(', ')}`);
for (const a of repl.assignments) {
  const before = snap.trips.find((t) => t.trip_id === a.trip_id);
  ok(`trip ${a.trip_id} (${fmt(before.sched_dep)}): ${reg(before.bus_id)} -> ${yellow(reg(a.bus_id))}, ${a.late_min} min late, driver stays ${driver(before.driver_id)}`);
}
note('Every other trip is left exactly as it was (NFR-07).');

step(4, 'Trip 1 runs 30 min late (flowchart 2: dependency graph + BFS)');
t0 = performance.now();
const delay = solve({ type: 'DELAY', trip_id: 1, delay_min: 30 }, snap);
ms = (performance.now() - t0).toFixed(1);
line(`Result: ${delay.status} in ${ms} ms. BFS reached, in order: trip ${delay.affected_trips.join(' -> trip ')}`);
for (const c of delay.changes) {
  const before = snap.trips.find((t) => t.trip_id === c.trip_id);
  const parts = [];
  if (c.delay_min !== undefined) parts.push(`delay recorded: ${c.delay_min} min`);
  if (c.sched_dep) parts.push(`departs ${fmt(before.sched_dep)} -> ${yellow(fmt(c.sched_dep))} (+${Math.round((new Date(c.sched_dep) - new Date(before.sched_dep)) / 60000)} min)`);
  if (c.platform_id !== undefined) parts.push(`platform ${pf(before.platform_id)} -> ${yellow(pf(c.platform_id))}`);
  ok(`trip ${c.trip_id}: ${parts.join(', ')}`);
}

step(5, 'Platform allocation (conflict graph COLOURING)');
const clash = copy();
const c4 = clash.trips.find((t) => t.trip_id === 4);
const c1 = clash.trips.find((t) => t.trip_id === 1);
c4.platform_id = c1.platform_id;
c4.sched_dep = '2026-11-20T08:10:00+05:30';
c4.sched_arr = '2026-11-20T08:55:00+05:30';
const ctt = new Timetable(clash);
note('A trip holds its platform for the 15 minutes before it departs (D4).');
line(`Move trip 4 to 08:10 on platform ${pf(c1.platform_id)}, only 10 min after trip 1 (${fmt(c1.sched_dep)}) leaves from it:`);
showViolations(detectConflicts(ctt));
const colour = allocatePlatforms(ctt, [4]);
if (colour.ok) ok(`colouring gives trip 4 the first free platform: ${yellow(pf(ctt.trip(4).platform_id))}. Check again:`);
showViolations(detectConflicts(ctt));

step(6, 'No solution: every other bus in maintenance');
const none = copy();
for (const b of none.buses) if (b.bus_id !== c1.bus_id) b.status = 'MAINTENANCE';
const fail = solve({ type: 'BREAKDOWN', trip_id: 1 }, none);
bad(`${fail.status} (${fail.reason}): no changes returned, the operator must decide`);

await finish('E1 demo finished: conflicts, min-heap, greedy replacement, BFS delay propagation and platform colouring all ran on the sample timetable.');
