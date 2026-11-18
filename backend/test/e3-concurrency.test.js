// E3 unit tests: locks, EDF queue, bounded queue, stale filter and the engine
// wiring, with a fake E2 (no database needed).
// Run with:  cd backend && npm test

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KeyedMutex, LockTimeoutError, acquireAll, MinHeap, EdfQueue, EdfDispatcher,
  BoundedQueue, SerialWorker, StaleFilter, createConcurrencyEngine, resourceKeys, delayMinutes,
} from '../src/e3-concurrency/index.js';

// sleep: waits ms milliseconds (used to make work take some time).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// fakeDb: an in-memory stand-in for E2 that records every call.
// Each function can be replaced through `overrides`.
function fakeDb(overrides = {}) {
  const calls = [];
  const seats = new Set();
  const db = {
    calls,
    async bookSeat(req) {
      calls.push(['bookSeat', req]);
      await sleep(2);
      const key = `${req.trip_id}:${req.seat_no}`;
      if (seats.has(key)) return { ok: false, error: 'SEAT_TAKEN' };
      seats.add(key);
      return { ok: true, booking_id: seats.size, status: 'CONFIRMED' };
    },
    async cancelBooking(id) { calls.push(['cancelBooking', id]); return { ok: true, booking_id: id }; },
    async getLastLocation() { return null; },
    async storeLocationUpdate(u) {
      calls.push(['storeLocationUpdate', u]);
      return { accepted: true, update_id: calls.length, scheduled_at: new Date('2026-11-20T08:10:00+05:30') };
    },
    async storeFeedback(f) { calls.push(['storeFeedback', f]); return { ok: true, feedback_id: 7, duplicate: false }; },
    async openDisruptionEvent(e) { calls.push(['openDisruptionEvent', e]); return { ok: true, event_id: 3, status: 'PENDING', merged: false }; },
    async updateDisruptionStatus(id, { from, to }) {
      calls.push(['updateDisruptionStatus', id, to]);
      return { ok: true, event_id: id, trip_id: id * 10, type: 'BREAKDOWN', delay_min: null, status: to };
    },
    async commitSchedule(changes, opts) {
      calls.push(['commitSchedule', changes, opts]);
      return { status: 'COMMITTED', trip_ids: changes.map((c) => c.trip_id) };
    },
    ...overrides,
  };
  return db;
}

describe('KeyedMutex', () => {
  test('second request for the same key waits until the first releases', async () => {
    const m = new KeyedMutex();
    const order = [];
    const first = await m.acquire('seat:1:5');
    const second = m.acquire('seat:1:5').then((release) => { order.push('second'); release(); });
    await sleep(5);
    order.push('first done');
    first();
    await second;
    assert.deepEqual(order, ['first done', 'second']);
    assert.equal(m.heldCount, 0);
  });

  test('different keys do not block each other', async () => {
    const m = new KeyedMutex();
    const a = await m.acquire('seat:1:1');
    const b = await m.acquire('seat:1:2');
    assert.equal(m.heldCount, 2);
    a(); b();
    assert.equal(m.heldCount, 0);
  });

  test('waiters are served first come, first served', async () => {
    const m = new KeyedMutex();
    const order = [];
    const release = await m.acquire('k');
    const waits = [1, 2, 3].map((n) => m.runExclusive('k', async () => { order.push(n); await sleep(1); }));
    release();
    await Promise.all(waits);
    assert.deepEqual(order, [1, 2, 3]);
  });

  test('a waiter gives up after the timeout and the lock still works', async () => {
    const m = new KeyedMutex();
    const release = await m.acquire('k');
    await assert.rejects(m.acquire('k', { timeoutMs: 20 }), (err) => err instanceof LockTimeoutError && err.code === 'LOCK_TIMEOUT');
    release();
    assert.equal(m.heldCount, 0, 'timed-out waiter must not keep the key');
    const again = await m.acquire('k', { timeoutMs: 20 });
    again();
  });

  test('runExclusive releases the lock even when the work throws; double release is harmless', async () => {
    const m = new KeyedMutex();
    await assert.rejects(m.runExclusive('k', async () => { throw new Error('boom'); }), /boom/);
    assert.equal(m.isLocked('k'), false);
    const r1 = await m.acquire('k');
    r1();
    r1();
    const r2 = await m.acquire('k');
    const waiting = m.acquire('k', { timeoutMs: 50 });
    r1(); // stale release must not free r2's lock
    assert.equal(m.isLocked('k'), true);
    r2();
    (await waiting)();
  });
});

describe('acquireAll (resource locks)', () => {
  test('two callers asking for the same keys in opposite order do not deadlock', async () => {
    const m = new KeyedMutex();
    const run = async (keys) => {
      const lock = await acquireAll(m, keys, { timeoutMs: 500 });
      assert.equal(lock.granted, true);
      await sleep(5);
      lock.release();
    };
    await Promise.all([run(['bus:1', 'driver:2']), run(['driver:2', 'bus:1'])]);
    assert.equal(m.heldCount, 0);
  });

  test('if one key is busy nothing stays held (all or nothing)', async () => {
    const m = new KeyedMutex();
    const busy = await m.acquire('platform:3');
    const lock = await acquireAll(m, ['bus:1', 'platform:3', 'trip:9'], { timeoutMs: 20 });
    assert.deepEqual(lock, { granted: false, key: 'platform:3' });
    busy();
    assert.equal(m.heldCount, 0);
  });

  test('resourceKeys lists the trip and every resource it is moved to', () => {
    assert.deepEqual(
      resourceKeys([{ trip_id: 1, bus_id: 4 }, { trip_id: 2, driver_id: 3, platform_id: 1, sched_dep: 'x' }]),
      ['trip:1', 'bus:4', 'trip:2', 'driver:3', 'platform:1'],
    );
  });
});

describe('EDF queue', () => {
  test('MinHeap pops 200 random numbers in sorted order', () => {
    const h = new MinHeap((a, b) => a < b);
    const nums = Array.from({ length: 200 }, () => Math.floor(Math.random() * 1000));
    nums.forEach((n) => h.push(n));
    const out = [];
    while (h.size) out.push(h.pop());
    assert.deepEqual(out, [...nums].sort((a, b) => a - b));
    assert.equal(h.pop(), undefined);
  });

  test('earliest deadline comes out first; equal deadlines keep arrival order', () => {
    const q = new EdfQueue();
    q.enqueue('trip 6 (09:30)', '2026-11-20T09:30:00+05:30');
    q.enqueue('trip 2 (09:00)', new Date('2026-11-20T09:00:00+05:30'));
    q.enqueue('trip 5 (10:00)', '2026-11-20T10:00:00+05:30');
    q.enqueue('trip 7 (09:00, later)', '2026-11-20T09:00:00+05:30');
    assert.equal(q.peek(), 'trip 2 (09:00)');
    assert.deepEqual([q.dequeue(), q.dequeue(), q.dequeue(), q.dequeue()],
      ['trip 2 (09:00)', 'trip 7 (09:00, later)', 'trip 6 (09:30)', 'trip 5 (10:00)']);
    assert.equal(q.dequeue(), undefined);
  });

  test('an invalid deadline is refused', () => {
    assert.throws(() => new EdfQueue().enqueue('x', 'not a date'), TypeError);
  });

  test('dispatcher handles events submitted together in deadline order, one at a time', async () => {
    const seen = [];
    let running = 0;
    const d = new EdfDispatcher(async (e) => {
      running++;
      assert.equal(running, 1, 'only one event at a time');
      seen.push(e);
      await sleep(2);
      running--;
      return `done ${e}`;
    });
    const results = await Promise.all([d.submit('late', 3000), d.submit('urgent', 1000), d.submit('middle', 2000)]);
    assert.deepEqual(seen, ['urgent', 'middle', 'late']);
    assert.deepEqual(results, ['done late', 'done urgent', 'done middle']);
  });

  test('a more urgent event that arrives while one is running goes next', async () => {
    const seen = [];
    const d = new EdfDispatcher(async (e) => { seen.push(e); await sleep(10); });
    const first = d.submit('A (running)', 1000);
    await sleep(2);
    const rest = [d.submit('C (late)', 5000), d.submit('B (urgent)', 2000)];
    await Promise.all([first, ...rest]);
    assert.deepEqual(seen, ['A (running)', 'B (urgent)', 'C (late)']);
  });

  test('a failing event rejects its own promise and the dispatcher keeps going', async () => {
    const d = new EdfDispatcher(async (e) => { if (e === 'bad') throw new Error('bad event'); return e; });
    const bad = d.submit('bad', 1);
    const good = d.submit('good', 2);
    await assert.rejects(bad, /bad event/);
    assert.equal(await good, 'good');
  });
});

describe('bounded producer-consumer queue', () => {
  test('a producer waits when the buffer is full and items stay in order', async () => {
    const q = new BoundedQueue(2);
    const putDone = [];
    const puts = [1, 2, 3, 4].map((n) => q.put(n).then(() => putDone.push(n)));
    await sleep(1);
    assert.equal(q.size, 2);
    assert.equal(q.waitingProducers, 2);
    assert.deepEqual(putDone, [1, 2]);
    const taken = [await q.take(), await q.take(), await q.take(), await q.take()];
    await Promise.all(puts);
    assert.deepEqual(taken, [1, 2, 3, 4]);
    assert.equal(q.size, 0);
  });

  test('a consumer waits when the buffer is empty', async () => {
    const q = new BoundedQueue(1);
    const taking = q.take();
    await q.put('x');
    assert.equal(await taking, 'x');
  });

  test('capacity must be a positive whole number', () => {
    assert.throws(() => new BoundedQueue(0), RangeError);
  });

  test('worker runs 30 jobs strictly one at a time and in order, with a small buffer', async () => {
    let running = 0;
    const done = [];
    const w = new SerialWorker(async (n) => {
      running++;
      assert.equal(running, 1);
      await sleep(1);
      done.push(n);
      running--;
      return n * 2;
    }, { capacity: 3 });
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => w.submit(i)));
    assert.deepEqual(done, Array.from({ length: 30 }, (_, i) => i));
    assert.deepEqual(results, done.map((n) => n * 2));
  });

  test('one failing job does not stop the worker', async () => {
    const w = new SerialWorker(async (n) => { if (n === 1) throw new Error('job 1 failed'); return n; });
    const [a, b, c] = [w.submit(0), w.submit(1), w.submit(2)];
    assert.equal(await a, 0);
    await assert.rejects(b, /job 1 failed/);
    assert.equal(await c, 2);
  });
});

describe('stale-update filter', () => {
  test('loads the last seq_no from storage once, then rejects old or repeated seq_no', async () => {
    let loads = 0;
    const f = new StaleFilter(async () => { loads++; return 4; });
    assert.equal(await f.isStale(1, 4), true);
    assert.equal(await f.isStale(1, 3), true);
    assert.equal(await f.isStale(1, 5), false);
    f.record(1, 5);
    assert.equal(await f.isStale(1, 5), true);
    f.record(1, 2); // never moves backwards
    assert.equal(await f.isStale(1, 5), true);
    assert.equal(loads, 1);
  });

  test('trips are tracked separately', async () => {
    const f = new StaleFilter(async () => 0);
    f.record(1, 9);
    assert.equal(await f.isStale(2, 1), false);
  });

  test('delayMinutes rounds to whole minutes and never goes below 0', () => {
    assert.equal(delayMinutes('2026-11-20T08:16:20+05:30', '2026-11-20T08:10:00+05:30'), 6);
    assert.equal(delayMinutes('2026-11-20T08:05:00+05:30', new Date('2026-11-20T08:10:00+05:30')), 0);
  });
});

describe('engine with a fake E2', () => {
  test('50 simultaneous requests for one seat: exactly one succeeds, never two in E2 at once', async () => {
    let inside = 0;
    let maxInside = 0;
    const db = fakeDb();
    const realBook = db.bookSeat;
    db.bookSeat = async (req) => {
      inside++;
      maxInside = Math.max(maxInside, inside);
      try { return await realBook(req); } finally { inside--; }
    };
    const e3 = createConcurrencyEngine({ db });
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) =>
      e3.bookSeat({ trip_id: 1, seat_no: 20, client_request_id: `r${i}` })));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.ok(results.filter((r) => !r.ok).every((r) => r.error === 'SEAT_TAKEN'));
    assert.equal(maxInside, 1);
    assert.equal(e3.stats().seat_locks_held, 0);
  });

  test('different seats are booked in parallel', async () => {
    let inside = 0;
    let maxInside = 0;
    const db = fakeDb({
      async bookSeat() { inside++; maxInside = Math.max(maxInside, inside); await sleep(5); inside--; return { ok: true }; },
    });
    const e3 = createConcurrencyEngine({ db });
    await Promise.all([1, 2, 3].map((seat_no) => e3.bookSeat({ trip_id: 1, seat_no })));
    assert.equal(maxInside, 3);
  });

  test('a waiter that times out on the seat lock gets SEAT_TAKEN (D11)', async () => {
    const db = fakeDb({ async bookSeat() { await sleep(60); return { ok: true, booking_id: 1 }; } });
    const e3 = createConcurrencyEngine({ db, seatLockTimeoutMs: 10 });
    const [a, b] = await Promise.all([e3.bookSeat({ trip_id: 1, seat_no: 1 }), e3.bookSeat({ trip_id: 1, seat_no: 1 })]);
    assert.equal(a.ok, true);
    assert.deepEqual([b.ok, b.error], [false, 'SEAT_TAKEN']);
  });

  test('check-ins: delay is computed, stale ones never reach E2', async () => {
    const db = fakeDb();
    const e3 = createConcurrencyEngine({ db });
    const checkIn = (seq_no) => ({ trip_id: 1, stop_id: 2, conductor_id: 1, event: 'DEPARTED', reported_at: '2026-11-20T08:16:00+05:30', seq_no });
    const r1 = await e3.reportLocation(checkIn(2));
    assert.deepEqual([r1.accepted, r1.delay_min], [true, 6]);
    assert.deepEqual(await e3.reportLocation(checkIn(1)), { accepted: false, reason: 'STALE' });
    assert.deepEqual(await e3.reportLocation(checkIn(2)), { accepted: false, reason: 'STALE' });
    assert.equal(db.calls.filter(([n]) => n === 'storeLocationUpdate').length, 1);
  });

  test('a check-in E2 refuses (INVALID_STOP) does not count as the latest one', async () => {
    let refuse = true;
    const db = fakeDb({
      async storeLocationUpdate() {
        if (refuse) { refuse = false; return { accepted: false, reason: 'INVALID_STOP' }; }
        return { accepted: true, update_id: 1, scheduled_at: '2026-11-20T08:16:00+05:30' };
      },
    });
    const e3 = createConcurrencyEngine({ db });
    const ci = { trip_id: 1, stop_id: 99, event: 'ARRIVED', reported_at: '2026-11-20T08:16:00+05:30', seq_no: 1 };
    assert.equal((await e3.reportLocation(ci)).reason, 'INVALID_STOP');
    assert.equal((await e3.reportLocation({ ...ci, stop_id: 2 })).accepted, true);
  });

  test('feedback: BREAKDOWN opens an event; OVERCROWDED and resends do not', async () => {
    const db = fakeDb();
    const e3 = createConcurrencyEngine({ db });
    const r = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', client_request_id: 'a' });
    assert.equal(r.event.event_id, 3);
    assert.deepEqual(db.calls.at(-1)[1], { trip_id: 1, type: 'BREAKDOWN', source: 'CONDUCTOR', feedback_id: 7 });
    const crowd = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'OVERCROWDED', client_request_id: 'b' });
    assert.equal(crowd.event, undefined);
    db.storeFeedback = async () => ({ ok: true, feedback_id: 7, duplicate: true });
    const resend = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', client_request_id: 'a' });
    assert.equal(resend.event, undefined);
    assert.equal(db.calls.filter(([n]) => n === 'openDisruptionEvent').length, 1);
  });

  test('check-ins and feedback are stored in the order they arrived', async () => {
    const db = fakeDb();
    const e3 = createConcurrencyEngine({ db, conductorQueueCapacity: 2 });
    const jobs = [];
    for (let seq = 1; seq <= 10; seq++) {
      jobs.push(e3.reportLocation({ trip_id: 1, stop_id: 2, event: 'ARRIVED', reported_at: '2026-11-20T08:10:00+05:30', seq_no: seq }));
      jobs.push(e3.reportFeedback({ trip_id: 1, type: 'ON_TIME', client_request_id: `f${seq}` }));
    }
    await Promise.all(jobs);
    const order = db.calls.map(([name, x]) => (name === 'storeLocationUpdate' ? `L${x.seq_no}` : `F${x.client_request_id.slice(1)}`));
    assert.deepEqual(order, Array.from({ length: 10 }, (_, i) => [`L${i + 1}`, `F${i + 1}`]).flat());
  });

  test('approved disruptions reach E1 in EDF order; locks are taken, released, then committed', async () => {
    const db = fakeDb();
    const solved = [];
    let e3;
    const solve = async (event) => {
      solved.push(event.event_id);
      return { status: 'FEASIBLE', changes: [{ trip_id: event.trip_id, bus_id: 4 }], affected_trips: [event.trip_id] };
    };
    e3 = createConcurrencyEngine({ db, solve });
    // Event 9 keeps E1 busy while events 1 and 2 wait; EDF picks among waiters.
    const busy = await e3.lockResources(['bus:4']);
    const first = await e3.approveDisruption(9, { deadline: '2026-11-20T08:00:00+05:30' });
    const a = await e3.approveDisruption(1, { deadline: '2026-11-20T10:00:00+05:30' });
    const b = await e3.approveDisruption(2, { deadline: '2026-11-20T09:00:00+05:30' });
    assert.deepEqual([a.ok, a.status], [true, 'IN_PROGRESS']);
    busy.release();
    const [, ra, rb] = await Promise.all([first.done, a.done, b.done]);
    assert.deepEqual(solved, [9, 2, 1]);
    assert.equal(ra.status, 'RESOLVED');
    assert.deepEqual(rb.changes, [{ trip_id: 20, bus_id: 4 }]);
    const commits = db.calls.filter(([n]) => n === 'commitSchedule');
    assert.deepEqual(commits.map(([, , opts]) => opts.event_id), [9, 2, 1]);
    assert.equal(e3.stats().resource_locks_held, 0);
  });

  test('commit is refused while another holder has the bus locked; retried, then succeeds', async () => {
    const db = fakeDb();
    const solve = async (e) => ({ status: 'FEASIBLE', changes: [{ trip_id: e.trip_id, bus_id: 4 }] });
    const e3 = createConcurrencyEngine({ db, solve, resourceLockTimeoutMs: 20 });
    const busy = await e3.lockResources(['bus:4']);
    setTimeout(() => busy.release(), 30);
    const { done } = await e3.approveDisruption(1);
    const r = await done;
    assert.equal(r.status, 'RESOLVED');
  });

  test('NO_FEASIBLE from E1 marks the event NO_FEASIBLE and commits nothing', async () => {
    const db = fakeDb();
    const e3 = createConcurrencyEngine({ db, solve: async () => ({ status: 'NO_FEASIBLE', changes: [], affected_trips: [10] }) });
    const r = await (await e3.approveDisruption(1)).done;
    assert.deepEqual([r.status, r.affected_trips], ['NO_FEASIBLE', [10]]);
    assert.equal(db.calls.some(([n]) => n === 'commitSchedule'), false);
    assert.deepEqual(db.calls.at(-1), ['updateDisruptionStatus', 1, 'NO_FEASIBLE']);
  });

  test('every commit rolled back: E1 is asked again, then NO_FEASIBLE after maxSolveAttempts', async () => {
    let solves = 0;
    const db = fakeDb({ async commitSchedule() { return { status: 'ROLLED_BACK', reason: 'RESOURCE_OVERLAP' }; } });
    const e3 = createConcurrencyEngine({
      db, maxSolveAttempts: 3,
      solve: async (e) => { solves++; return { status: 'FEASIBLE', changes: [{ trip_id: e.trip_id, bus_id: 2 }] }; },
    });
    const r = await (await e3.approveDisruption(1)).done;
    assert.deepEqual([r.status, r.reason, solves], ['NO_FEASIBLE', 'RESOURCE_OVERLAP', 3]);
    assert.equal(e3.stats().resource_locks_held, 0);
  });

  test('a crashing solver or a missing one leaves the event for the operator', async () => {
    const e3 = createConcurrencyEngine({ db: fakeDb(), solve: async () => { throw new Error('solver bug'); } });
    const r = await (await e3.approveDisruption(1)).done;
    assert.deepEqual([r.status, r.reason, r.detail], ['NO_FEASIBLE', 'ERROR', 'solver bug']);
    const noSolver = createConcurrencyEngine({ db: fakeDb() });
    assert.equal((await (await noSolver.approveDisruption(1)).done).reason, 'NO_SOLVER');
  });

  test('approving an event that is not PENDING is refused and nothing is queued', async () => {
    const db = fakeDb({ async updateDisruptionStatus() { return { ok: false, error: 'INVALID_EVENT_STATE' }; } });
    let solves = 0;
    const e3 = createConcurrencyEngine({ db, solve: async () => { solves++; } });
    assert.deepEqual(await e3.approveDisruption(1), { ok: false, error: 'INVALID_EVENT_STATE' });
    assert.equal(solves, 0);
  });
});
