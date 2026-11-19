// demo-e3.js: shows E3 (Resource Allocation and Concurrency Control Engine,
// owner Satvik TM): locks, EDF queue, bounded producer-consumer queue and
// the stale-update filter, then the full disruption path E3 -> E1 -> E2.
// Run: cd backend && npm run demo:e3   (needs Docker / PostgreSQL running)
// Works on the TEST database only; it is reset at the start.

import { performance } from 'node:perf_hooks';
import { KeyedMutex, EdfQueue, SerialWorker, createConcurrencyEngine } from '../../src/e3-concurrency/index.js';
import { createSolver } from '../../src/e1-scheduling/index.js';
import * as e2 from '../../src/e2-database/index.js';
import { bad, finish, line, note, ok, prepare, step, title, yellow } from './common.js';

title('E3  Resource Allocation and Concurrency Control Engine  (Satvik TM)');
await prepare();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const engine = createConcurrencyEngine({ solve: createSolver({ getTrip: e2.getTrip, getSnapshot: e2.getSnapshot }) });

step(1, 'Keyed mutex: one holder per key, different keys in parallel');
const mutex = new KeyedMutex();
// timed: runs jobs at once and reports how long they took together.
async function timed(keys) {
  const t0 = performance.now();
  await Promise.all(keys.map((k) => mutex.runExclusive(k, () => sleep(200))));
  return Math.round(performance.now() - t0);
}
ok(`2 jobs of 200 ms on the SAME seat lock:      ${yellow(await timed(['seat:1:5', 'seat:1:5']) + ' ms')} (they waited for each other)`);
ok(`2 jobs of 200 ms on DIFFERENT seat locks:    ${yellow(await timed(['seat:1:5', 'seat:1:6']) + ' ms')} (they ran together)`);

step(2, '50 passengers / conductors try to book seat 30 of trip 1 at the same moment');
let t0 = performance.now();
const tries = await Promise.all(Array.from({ length: 50 }, (_, i) => engine.bookSeat({
  trip_id: 1, seat_no: 30, passenger_name: `Passenger ${i + 1}`, channel: i % 2 ? 'ON_SPOT' : 'ONLINE',
  user_id: i % 2 ? null : 4, conductor_id: i % 2 ? 1 : null, client_request_id: `demo-e3-${Date.now()}-${i}`,
})));
const winners = tries.filter((r) => r.ok);
(winners.length === 1 ? ok : bad)(`${winners.length} booking confirmed (#${winners[0]?.booking_id}), ${tries.length - winners.length} got SEAT_TAKEN, in ${Math.round(performance.now() - t0)} ms (NFR-08)`);
note('The seat lock lets one request reach E2 at a time; the others wait, then E2 says the seat is taken (D11).');

step(3, 'EDF priority queue: the most urgent disruption is handled first');
const edf = new EdfQueue();
const at = (hhmm) => `2026-11-20T${hhmm}:00+05:30`;
const arrivals = [
  ['delay on trip 5', '10:00'], ['breakdown on trip 1', '08:00'], ['delay on trip 6', '09:30'],
  ['delay on trip 2', '09:00'], ['second report for 09:00', '09:00'],
];
arrivals.forEach(([what, when]) => edf.enqueue(`${what} (next departure ${when})`, at(when)));
line(`Arrived in this order: ${arrivals.map(([w]) => w).join(' | ')}`);
let rank = 1;
while (edf.size) ok(`#${rank++} ${edf.dequeue()}`);
note('Deadline = departure of the next affected trip (D12); equal deadlines keep their arrival order.');

step(4, 'Bounded producer-consumer queue (capacity 2): conductor events handled one at a time, in order');
const log = [];
let running = 0;
let maxRunning = 0;
const worker = new SerialWorker(async (job) => {
  running++; maxRunning = Math.max(maxRunning, running);
  log.push(`start ${job}`);
  await sleep(40);
  log.push(`done ${job}`);
  running--;
}, { capacity: 2 });
await Promise.all(['check-in A', 'check-in B', 'feedback C', 'check-in D', 'check-in E'].map((j) => worker.submit(j)));
ok(log.join(' -> '));
ok(`at most ${maxRunning} event in progress at any time; the producer waited whenever the 2-slot buffer was full`);

step(5, 'Stale-update filter on conductor check-ins (trip 1)');
// checkIn: one check-in through E3's queue + stale filter into E2.
async function checkIn(seq_no, stop_id, event, hhmm) {
  const r = await engine.reportLocation({ trip_id: 1, conductor_id: 1, stop_id, event, reported_at: at(hhmm), seq_no });
  const label = `seq ${seq_no}, stop ${stop_id} ${event} at ${hhmm}`;
  if (r.accepted) ok(`${label} -> stored, ${yellow(r.delay_min + ' min late')}`);
  else bad(`${label} -> ${r.reason} (dropped, never reaches E2)`);
}
await checkIn(1, 1, 'DEPARTED', '08:02');
await checkIn(3, 2, 'ARRIVED', '08:18');
await checkIn(2, 1, 'DEPARTED', '08:02');
await checkIn(3, 2, 'ARRIVED', '08:18');
note('A phone that lost network resends old check-ins; anything not newer than the last seq_no is ignored.');

step(6, 'Full path: breakdown approved -> EDF -> E1 solves -> E3 locks -> E2 commits');
const ev = await engine.raiseDisruption({ trip_id: 1, type: 'BREAKDOWN' });
line(`Breakdown event #${ev.event_id} raised for trip 1 (status ${ev.status})`);
t0 = performance.now();
const approved = await engine.approveDisruption(ev.event_id, { deadline: at('08:00') });
const outcome = await approved.done;
const took = Math.round(performance.now() - t0);
(outcome.status === 'RESOLVED' ? ok : bad)(`event #${outcome.event_id} ${outcome.status} in ${took} ms; trips changed: ${outcome.affected_trips.join(', ')}`);
const regs = new Map((await e2.pool.query('SELECT bus_id, registration_no FROM buses')).rows.map((b) => [b.bus_id, b.registration_no]));
for (const c of outcome.changes) line(`   trip ${c.trip_id} -> ${c.bus_id ? `bus ${regs.get(c.bus_id)}` : 'times / platform only'}`);
const [held] = (await e2.pool.query('SELECT status FROM disruption_events WHERE event_id = $1', [ev.event_id])).rows;
ok(`stored event status in the database: ${held.status}`);

await finish('E3 demo finished: locks, EDF ordering, the bounded queue and the stale filter all worked, and the breakdown went through E1 and E2.');
