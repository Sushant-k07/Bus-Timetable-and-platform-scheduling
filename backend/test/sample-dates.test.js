// Tests for moveSampleToToday (E2, sample-dates.js): the development reset
// moves the seeded day to "today" and repeats it for the following days.
// Runs against the test database, rebuilt from the seed before each test.

import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, checkConnection, closePool, resetDatabase, moveSampleToToday, searchTrips } from '../src/e2-database/index.js';

const dbUp = await checkConnection();
const skip = dbUp ? false : 'PostgreSQL not reachable: start the database first';
after(closePool);

// tripsOn: trip ids that depart on one India-time day.
async function tripsOn(day) {
  const r = await pool.query(
    `SELECT trip_id FROM trips WHERE (sched_dep AT TIME ZONE 'Asia/Kolkata')::date = $1::date ORDER BY trip_id`, [day]);
  return r.rows.map((x) => x.trip_id);
}

describe('sample trips moved to today (db:reset)', { skip }, () => {
  beforeEach(async () => { await resetDatabase(pool); });

  test('moves the 6 seed trips to today, same time of day, bookings kept', async () => {
    const r = await moveSampleToToday(pool, { today: '2026-12-03', extraDays: 0 });
    assert.deepEqual(r, { today: '2026-12-03', moved: 6, copied: 0 });
    assert.deepEqual(await tripsOn('2026-12-03'), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(await tripsOn('2026-11-20'), []);
    const t1 = (await pool.query(`SELECT to_char(sched_dep AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS d FROM trips WHERE trip_id = 1`)).rows[0].d;
    assert.equal(t1, '2026-12-03 08:00');
    const booked = await pool.query(`SELECT count(*)::int AS n FROM bookings WHERE trip_id = 1 AND status = 'CONFIRMED'`);
    assert.equal(booked.rows[0].n, 2);
  });

  test('copies the day onto the next days with the bus links, copies start empty', async () => {
    const r = await moveSampleToToday(pool, { today: '2026-11-30', extraDays: 2 });
    assert.equal(r.copied, 12);
    assert.equal((await tripsOn('2026-12-01')).length, 6); // crosses into December
    assert.equal((await tripsOn('2026-12-02')).length, 6);
    const links = await pool.query('SELECT count(*)::int AS n FROM trip_dependency');
    assert.equal(links.rows[0].n, 9); // 3 seed links x 3 days
    const found = await searchTrips({ from_stop_id: 1, to_stop_id: 5, date: '2026-12-02' });
    assert.equal(found.length, 3);
    assert.ok(found.every((t) => t.seats_available === t.capacity));
  });
});
