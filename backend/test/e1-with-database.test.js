// E1 + E3 + E2 together against the PostgreSQL test database: the real
// solver reads the snapshot from E2, E3 locks, E2 commits (handbook 4.14
// sequence 1). Skipped when PostgreSQL is not running.

import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import * as e2 from '../src/e2-database/index.js';
import { createSolver } from '../src/e1-scheduling/index.js';
import { createConcurrencyEngine } from '../src/e3-concurrency/index.js';

const { pool, checkConnection, closePool, resetDatabase, openDisruptionEvent } = e2;
const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';

after(closePool);

// engine: E3 wired to the real E1 solver, which reads from the real E2.
const engine = () => createConcurrencyEngine({ solve: createSolver({ getTrip: e2.getTrip, getSnapshot: e2.getSnapshot }) });

// trips: id -> { bus_id, platform_id, dep, arr, delay_min } read from the table.
async function trips() {
  const { rows } = await pool.query('SELECT trip_id, bus_id, platform_id, sched_dep, sched_arr, delay_min FROM trips ORDER BY trip_id');
  return Object.fromEntries(rows.map((r) => [r.trip_id, r]));
}

const at = (hhmm) => new Date(`2026-11-20T${hhmm}:00+05:30`).getTime();

describe('E1 with E3 and the database', { skip }, () => {
  beforeEach(async () => {
    await resetDatabase(pool);
  });

  test('breakdown on trip 1: replacement buses committed, event RESOLVED, schedule still valid', async () => {
    const e3 = engine();
    const fb = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', remark: 'Engine failure', client_request_id: 'it-bd-1' });
    const outcome = await (await e3.approveDisruption(fb.event.event_id)).done;
    assert.equal(outcome.status, 'RESOLVED');
    const t = await trips();
    assert.deepEqual([t[1].bus_id, t[2].bus_id, t[5].bus_id], [4, 3, 3]);
    assert.equal(t[1].sched_dep.getTime(), at('08:00'), 'spare bus was free: no late start');
    const ev = await pool.query('SELECT status FROM disruption_events WHERE event_id = $1', [fb.event.event_id]);
    assert.equal(ev.rows[0].status, 'RESOLVED');
    assert.equal(e3.stats().resource_locks_held, 0);
  });

  test('delay of 30 min on trip 1: trips 2 and 5 are pushed back and trip 2 changes platform', async () => {
    const e3 = engine();
    const ev = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'OPERATOR', delay_min: 30 });
    const outcome = await (await e3.approveDisruption(ev.event_id)).done;
    assert.equal(outcome.status, 'RESOLVED');
    assert.deepEqual(outcome.affected_trips, [1, 2, 5]);
    const t = await trips();
    assert.equal(t[1].delay_min, 30);
    assert.deepEqual([t[2].sched_dep.getTime(), t[2].sched_arr.getTime(), t[2].platform_id], [at('09:25'), at('10:10'), 1]);
    assert.deepEqual([t[5].sched_dep.getTime(), t[5].sched_arr.getTime()], [at('10:20'), at('11:05')]);
    assert.equal(t[6].sched_dep.getTime(), at('09:30'), 'unrelated trip untouched');
  });

  test('small delay with no knock-on effect: event RESOLVED without a commit', async () => {
    await pool.query('UPDATE trips SET delay_min = 4 WHERE trip_id = 1');
    const e3 = engine();
    const ev = await openDisruptionEvent({ trip_id: 1, type: 'DELAY', source: 'OPERATOR', delay_min: 4 });
    const outcome = await (await e3.approveDisruption(ev.event_id)).done;
    assert.deepEqual([outcome.status, outcome.changes], ['RESOLVED', []]);
    const row = await pool.query('SELECT status FROM disruption_events WHERE event_id = $1', [ev.event_id]);
    assert.equal(row.rows[0].status, 'RESOLVED');
  });

  test('no usable bus: NO_FEASIBLE, nothing changed, operator must act', async () => {
    await pool.query("UPDATE buses SET status = 'MAINTENANCE' WHERE bus_id <> 1");
    const before = await trips();
    const e3 = engine();
    const fb = await e3.reportFeedback({ trip_id: 1, conductor_id: 1, type: 'BREAKDOWN', client_request_id: 'it-bd-2' });
    const outcome = await (await e3.approveDisruption(fb.event.event_id)).done;
    assert.deepEqual([outcome.status, outcome.reason], ['NO_FEASIBLE', 'NO_REPLACEMENT_BUS']);
    assert.deepEqual(await trips(), before);
  });
});
