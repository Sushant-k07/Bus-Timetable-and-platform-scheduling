// demo-e2.js: shows E2 (Data Integrity and Transaction Consistency Engine,
// owner Sushant Kulkarni) protecting the data in PostgreSQL.
// Run: cd backend && npm run demo:e2   (needs Docker / PostgreSQL running)
// Works on the TEST database only; it is reset at the start.

import * as e2 from '../../src/e2-database/index.js';
import { bad, finish, fmt, line, note, ok, prepare, step, table, title, yellow } from './common.js';

title('E2  Data Integrity and Transaction Consistency Engine  (Sushant Kulkarni)');
await prepare();
const q = async (sql, params) => (await e2.pool.query(sql, params)).rows;
let n = 0;
const rid = () => `demo-e2-${Date.now()}-${++n}`;

step(1, 'Normalised schema, constraints and triggers');
const tables = await q(`SELECT table_name FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations' ORDER BY 1`);
ok(`${tables.length} tables: ${tables.map((t) => t.table_name).join(', ')}`);
const [idx] = await q(`SELECT indexdef FROM pg_indexes WHERE indexname = 'bookings_one_active_per_seat'`);
ok(`one active booking per seat (D8): ${yellow(idx.indexdef.replace('CREATE UNIQUE INDEX ', ''))}`);
const trig = await q(`SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema = 'public' ORDER BY 1`);
ok(`triggers: ${trig.map((t) => t.trigger_name).join(', ')}`);

step(2, 'bookSeat: one transaction, trip row locked FOR SHARE');
const seats = async () => (await q(`SELECT seat_no FROM bookings WHERE trip_id = 1 AND status = 'CONFIRMED' ORDER BY seat_no`)).map((r) => r.seat_no).join(', ');
line(`Trip 1 confirmed seats before: ${await seats()}`);
const first = { trip_id: 1, seat_no: 10, passenger_name: 'Anil Desai', channel: 'ONLINE', user_id: 4, client_request_id: rid() };
const b1 = await e2.bookSeat(first);
ok(`online booking, seat 10 -> booking #${b1.booking_id} ${b1.status}, fare Rs ${b1.fare} (routes.base_fare, D4)`);
const b2 = await e2.bookSeat({ trip_id: 1, seat_no: 10, passenger_name: 'Walk-in', channel: 'ON_SPOT', conductor_id: 1, client_request_id: rid() });
bad(`on-spot booking of the same seat -> ${b2.error} (same seat inventory for both channels)`);
const b3 = await e2.bookSeat(first);
ok(`same request sent again (phone resend) -> booking #${b3.booking_id}, duplicate = ${b3.duplicate}: still ONE row`);
const b4 = await e2.bookSeat({ ...first, seat_no: 99, client_request_id: rid() });
bad(`seat 99 on a 40-seat bus -> ${b4.error} (trigger bookings_check_seat)`);
const c = await e2.cancelBooking(b1.booking_id);
const b5 = await e2.bookSeat({ ...first, client_request_id: rid() });
ok(`cancel #${c.booking_id} -> seat 10 is free again and can be resold: booking #${b5.booking_id} ${b5.status}`);
line(`Trip 1 confirmed seats after: ${await seats()}`);

step(3, '20 simultaneous bookings of ONE seat straight to the database (no E3 lock)');
const results = await Promise.all(Array.from({ length: 20 }, (_, i) => e2.bookSeat({
  trip_id: 1, seat_no: 25, passenger_name: `Passenger ${i + 1}`, channel: i % 2 ? 'ON_SPOT' : 'ONLINE',
  user_id: i % 2 ? null : 4, conductor_id: i % 2 ? 1 : null, client_request_id: rid(),
})));
const won = results.filter((r) => r.ok).length;
(won === 1 ? ok : bad)(`${won} succeeded, ${results.length - won} refused with SEAT_TAKEN: the partial unique index is the last line of defence (NFR-08)`);

step(4, 'commitSchedule: all or nothing (NFR-02)');
const busOf = async (id) => (await q('SELECT b.registration_no FROM trips t JOIN buses b USING (bus_id) WHERE trip_id = $1', [id]))[0].registration_no;
line(`Before: trip 1 on ${await busOf(1)}, trip 4 on ${await busOf(4)}`);
const badCommit = await e2.commitSchedule([{ trip_id: 1, bus_id: 4 }, { trip_id: 4, bus_id: 2 }]);
bad(`change trip 1 -> bus 4 (fine) AND trip 4 -> bus 2 (busy with trip 3): ${badCommit.status} ${badCommit.reason}`);
line(`After the failed commit: trip 1 still on ${await busOf(1)}, trip 4 still on ${await busOf(4)} - nothing half-done`);
const good = await e2.commitSchedule([{ trip_id: 1, bus_id: 4 }]);
ok(`only the valid change: ${good.status} for trip ${good.trip_ids.join(', ')} -> trip 1 now on ${await busOf(1)}`);

step(5, 'Conductor data guarded by the database');
const [off] = await q(`SELECT s.stop_id, s.name FROM stops s WHERE s.stop_id NOT IN (SELECT stop_id FROM route_stops WHERE route_id = 1) ORDER BY 1 LIMIT 1`);
const loc = await e2.storeLocationUpdate({ trip_id: 1, stop_id: off.stop_id, conductor_id: 1, event: 'ARRIVED', reported_at: new Date(), seq_no: 1 });
bad(`check-in at "${off.name}" (not on route R1) -> ${loc.reason} (trigger location_updates_check_stop)`);
const good1 = await e2.storeLocationUpdate({ trip_id: 1, stop_id: 1, conductor_id: 1, event: 'DEPARTED', reported_at: '2026-11-20T08:02:00+05:30', seq_no: 1 });
ok(`check-in at Hubballi CBT -> stored as update #${good1.update_id}, bus was due at ${fmt(good1.scheduled_at)}`);
const again = await e2.storeLocationUpdate({ trip_id: 1, stop_id: 2, conductor_id: 1, event: 'ARRIVED', reported_at: new Date(), seq_no: 1 });
bad(`another check-in with the same seq_no 1 -> ${again.reason} (unique per trip)`);

step(6, 'Read query: searchTrips Hubballi CBT -> Dharwad CBT on 20 Nov 2026');
const found = await e2.searchTrips({ from_stop_id: 1, to_stop_id: 5, date: '2026-11-20' });
table(['Trip', 'Departs', 'Arrives', 'Free seats'], found.map((t) => [t.trip_id, fmt(t.dep_at_from), fmt(t.arr_at_to), t.seats_available]));
note('Trips of route R2 (Dharwad -> Hubballi) are not listed: wrong direction.');
note('Trip 1 shows fewer free seats because step 4 moved it to the 30-seat bus KA-25-F-1004.');

await finish('E2 demo finished: constraints, triggers, idempotent bookings, the unique seat index and all-or-nothing commits all held.');
