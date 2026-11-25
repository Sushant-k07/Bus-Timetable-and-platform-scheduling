// sample-dates.js (E2): makes the sample timetable usable on any day.
// The seed file keeps every trip on a fixed day (SEED_DAY) so tests and
// demos always see the same data. For the development database that day is
// soon in the past, which passengers can't book. moveSampleToToday() moves
// the seeded day to today (India time) and copies that day's timetable onto
// the following days, so the app always has buses to search and book.
// Only `npm run db:reset` calls it; tests and demos never do.

export const SEED_DAY = '2026-11-20';

// moveSampleToToday: shifts every trip on SEED_DAY by whole days so it runs
// on `today`, then copies those trips (with their bus -> next-trip links)
// onto the next `extraDays` days. Bookings stay on the moved trips; copies
// start empty. Runs in one transaction: all or nothing.
// Returns { today, moved, copied } for the reset script to print.
export async function moveSampleToToday(pool, { today, extraDays = 6 } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const day = today ?? (await client.query(
      "SELECT to_char((now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS d")).rows[0].d;

    // 1. Move the seeded day to today (times of day stay the same).
    const moved = await client.query(
      `UPDATE trips
          SET sched_dep = sched_dep + ($2::date - $1::date) * interval '1 day',
              sched_arr = sched_arr + ($2::date - $1::date) * interval '1 day'
        WHERE (sched_dep AT TIME ZONE 'Asia/Kolkata')::date = $1::date
        RETURNING trip_id`,
      [SEED_DAY, day]);
    const base = (await client.query(
      `SELECT * FROM trips WHERE trip_id = ANY($1) ORDER BY trip_id`, [moved.rows.map((r) => r.trip_id)])).rows;
    const links = (await client.query(
      `SELECT * FROM trip_dependency WHERE prev_trip_id = ANY($1)`, [base.map((t) => t.trip_id)])).rows;

    // 2. Copy the day onto the following days, keeping the trip links.
    let copied = 0;
    for (let n = 1; n <= extraDays; n++) {
      const newId = new Map();
      for (const t of base) {
        const r = await client.query(
          `INSERT INTO trips (route_id, bus_id, driver_id, conductor_id, platform_id, sched_dep, sched_arr)
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz + $8 * interval '1 day', $7::timestamptz + $8 * interval '1 day')
           RETURNING trip_id`,
          [t.route_id, t.bus_id, t.driver_id, t.conductor_id, t.platform_id, t.sched_dep, t.sched_arr, n]);
        newId.set(t.trip_id, r.rows[0].trip_id);
        copied++;
      }
      for (const l of links) {
        if (!newId.has(l.next_trip_id)) continue;
        await client.query(
          `INSERT INTO trip_dependency (prev_trip_id, next_trip_id, min_turnaround_min) VALUES ($1, $2, $3)`,
          [newId.get(l.prev_trip_id), newId.get(l.next_trip_id), l.min_turnaround_min]);
      }
    }
    await client.query('COMMIT');
    return { today: day, moved: moved.rowCount, copied };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
