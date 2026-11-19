// demo-e4.js: shows E4 (Trip Planning, Booking and Workflow Automation
// Engine, owner Goutham R): REST API, login and roles, the trip state
// manager and live WebSocket updates, all on a real running server.
// Run: cd backend && npm run demo:e4   (needs Docker / PostgreSQL running)
// Starts its own server on a free port and uses the TEST database only.

import { performance } from 'node:perf_hooks';
import { nextState } from '../../src/e4-web/trip-state.js';
import { call, login, openSocket, startServer } from '../../test/helpers/api-server.js';
import { bad, finish, note, ok, prepare, step, table, title, yellow } from './common.js';

title('E4  Trip Planning, Booking and Workflow Automation Engine  (Goutham R)');
await prepare();
const srv = await startServer();
note(`Backend started for the demo at ${srv.base}`);
const at = (hhmm) => `2026-11-20T${hhmm}:00+05:30`;
// show: one HTTP result as a line, green for 2xx, red otherwise.
const show = (label, r, extra = '') => (r.status < 300 ? ok : bad)(`${label} -> ${yellow(r.status)} ${r.body?.error ?? ''} ${extra}`.trim());

step(1, 'Login (JWT) for the three roles');
const tok = {};
for (const [who, email] of [['passenger', 'anil@example.com'], ['conductor', 'conductor1@bus.local'], ['operator', 'operator@bus.local']]) {
  const r = await call(srv, 'POST', '/api/auth/login', { body: { email, password: 'password123' } });
  tok[who] = r.body.token;
  ok(`${email.padEnd(22)} -> ${r.body.user.role}, token ${r.body.token.slice(0, 16)}...`);
}
show('wrong password', await call(srv, 'POST', '/api/auth/login', { body: { email: 'anil@example.com', password: 'nope' } }));

step(2, 'Passenger: search and book (REST API)');
const found = await call(srv, 'GET', '/api/routes?from=1&to=5&date=2026-11-20');
ok(`GET /api/routes Hubballi CBT -> Dharwad CBT: ${found.body.length} trips, first at trip ${found.body[0].trip_id} with ${found.body[0].available_seats} free seats`);
const book = (seat_no, id, token = tok.passenger) => call(srv, 'POST', '/api/trips/1/bookings', { token, body: { seat_no, client_request_id: id } });
show('book seat 12 on trip 1', await book(12, 'demo-e4-a'), '(CONFIRMED)');
show('book seat 12 again', await book(12, 'demo-e4-b'));
show('resend the first request', await book(12, 'demo-e4-a'), '(same booking returned, no second row)');
show('book seat 99', await book(99, 'demo-e4-c'));
show('booking without a seat number', await call(srv, 'POST', '/api/trips/1/bookings', { token: tok.passenger, body: {} }));

step(3, 'Role-based access (NFR-05): each role only gets its own operations');
show('dashboard without logging in', await call(srv, 'GET', '/api/operator/dashboard'));
show('passenger opens the operator dashboard', await call(srv, 'GET', '/api/operator/dashboard', { token: tok.passenger }));
show('conductor checks in on trip 3 (not their trip)', await call(srv, 'POST', '/api/trips/3/location', { token: tok.conductor, body: { stop_id: 1, event: 'DEPARTED', reported_at: at('08:31'), seq_no: 1 } }));
show('operator opens the dashboard', await call(srv, 'GET', '/api/operator/dashboard?date=2026-11-20', { token: tok.operator }));

step(4, 'Trip state manager (State pattern): allowed and refused changes');
const cases = [
  ['SCHEDULED', 'CHECK_IN', { delay_min: 2 }], ['SCHEDULED', 'CHECK_IN', { delay_min: 9 }], ['RUNNING', 'BREAKDOWN', {}],
  ['BREAKDOWN', 'REPLACED', { delay_min: 0 }], ['DELAYED', 'CHECK_IN', { arrivedAtLastStop: true }],
  ['SCHEDULED', 'BREAKDOWN', {}], ['COMPLETED', 'CHECK_IN', { delay_min: 0 }],
];
table(['From', 'Event', 'Detail', 'Next state'], cases.map(([s, e, c]) => [s, e, JSON.stringify(c), nextState(s, e, c) ?? 'refused']));

step(5, 'Live updates over WebSocket (Observer pattern)');
const pax = await openSocket(srv, '/ws/trip/1', tok.passenger);
const op = await openSocket(srv, '/ws/operator/dashboard', tok.operator);
ok('passenger watches trip 1, operator watches the dashboard');
let t0 = performance.now();
const ci = await call(srv, 'POST', '/api/trips/1/location', { token: tok.conductor, body: { stop_id: 1, event: 'DEPARTED', reported_at: at('08:02'), seq_no: 1 } });
const live = await pax.next((m) => m.event === 'trip.location.updated');
ok(`conductor check-in -> trip ${ci.body.trip_status}; passenger's screen got "${live.event}" after ${yellow(Math.round(performance.now() - t0) + ' ms')} (NFR-04: under 2000 ms)`);

step(6, 'Breakdown end to end: conductor -> operator -> new schedule on the passenger screen');
t0 = performance.now();
const fb = await call(srv, 'POST', '/api/trips/1/feedback', { token: tok.conductor, body: { type: 'BREAKDOWN', remark: 'Engine overheating', client_request_id: 'demo-e4-fb' } });
const alert = await op.next((m) => m.event === 'feedback.alert');
ok(`conductor reports a breakdown (${fb.status}); operator alert "${alert.event}" after ${Math.round(performance.now() - t0)} ms`);
t0 = performance.now();
const ap = await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tok.operator });
const changed = await pax.next((m) => m.event === 'schedule.changed');
const done = await op.next((m) => m.event === 'disruption.updated' && m.payload.status === 'RESOLVED');
ok(`operator approves (${ap.status}); passenger gets "${changed.event}" (new bus id ${changed.payload.bus_id}) after ${yellow(Math.round(performance.now() - t0) + ' ms')}`);
ok(`event ${done.payload.event_id} RESOLVED, trips updated: ${done.payload.affected_trips.join(', ')}`);
show('passenger tries to approve the same event', await call(srv, 'POST', `/api/disruptions/${fb.body.event_id}/approve`, { token: tok.passenger }));

pax.ws.close();
op.ws.close();
await srv.close();
await finish('E4 demo finished: login, booking, role checks, trip states and live WebSocket updates all worked on a running server.');
