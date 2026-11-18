# Requirements traceability and test evidence

Requirement IDs follow decision D2: FR-01..FR-09 and NFR-01..NFR-07 from *Review 2 final*,
FR-10..FR-13 and NFR-08 from handbook 4.22. Every test listed here runs with
`cd backend && npm test` (151 tests) or `cd frontend && npm test` (7 tests).

Last full run: 2026-11-18, PostgreSQL 16 in Docker. **158 / 158 passed** (3 consecutive backend runs).

Test files (all in `backend/test/` unless noted):
`e1-scheduling` (26), `e1-with-database` (4), `e2-database` (32), `e3-concurrency` (35),
`e3-with-database` (7), `e4-unit` (8), `e4-api` (30), `health` (2), `integration` (7, scenarios S1–S7),
`frontend/src/lib/lib.test.js` (7).

## Functional requirements

| Req | Requirement | Engines | Implemented in | Acceptance condition (Review 2 / below) | Tests | Result |
|---|---|---|---|---|---|---|
| FR-01 | Search trips by source, destination, date; show seats | E4, E2 | `e2-database/queries.js` searchTrips · `GET /api/routes` · passenger Search screen | Valid route/date → trips with departure, arrival, seat count; otherwise a clear "no trips" message | e4-api "search…"; e2 "searchTrips…"; integration S6 | Pass |
| FR-02 | Reserve seats, keep booking information | E4, E3, E2 | `POST /api/trips/{id}/bookings` → E3 seat lock → E2 bookSeat | Free seat can be booked, count goes down; a taken seat cannot | e4-api bookings (5 tests); e2 bookSeat (9); integration S2 | Pass |
| FR-03 | Maintain buses, drivers, trips, routes, platforms, timetable | E2 (+E4 screens) | `db/migrations`, `e2-database/master-data.js`, `/api/operator/*`, Master data + Timetable screens | Data stays valid and linked (FKs, CHECKs, exclusion constraints) | e2 schema (3); e4-api master data, routes, trips | Pass |
| FR-04 | Detect bus, driver, platform, timing conflicts | E1, E3, E2 | `e1-scheduling/conflicts.js`; E2 exclusion constraints + platform check | Overlaps detected and rejected / flagged | e1 conflict detection (6); e2 commitSchedule overlap (4); e4-api "clash with a busy bus -> 409" | Pass |
| FR-05 | Replacement bus, minimal changes; report no-solution | E1, E3, E2 | `e1-scheduling/replacement.js` (filter + min-heap + greedy), E3 approve → lock → commit | Feasible replacement; unaffected trips kept; no-solution reported | e1 replacement (9); e1-with-database (2); integration S1, S5 | Pass |
| FR-06 | Propagate delays to dependent trips | E1 | `e1-scheduling/delay-propagation.js` (BFS, D13) | Downstream trips found; only affected trips updated | e1 delay propagation (5); integration S4 | Pass |
| FR-07 | Platform conflict → reallocate | E1 | `e1-scheduling/platform-colouring.js` | Overlap detected, another platform assigned if one is free | e1 platform allocation (4); integration S4 (trip 2 → P1) | Pass |
| FR-08 | Full bus → next available bus for the same journey | E4, E2 | `GET /api/routes` `next_available`; Search screen "next with seats …" | Next same-journey trip with seats shown; none → clear message | integration S6 | Pass |
| FR-09 | Control-room event entry; passenger updates after changes | E4 | `POST /api/disruptions`, approve; WebSocket `schedule.changed`; dashboard + trip page | Approved change visible to control room and passengers (bus / time / platform) | integration S1, S4; e4-api breakdown e2e | Pass |
| FR-10 | Conductor on-spot booking | E4, E3, E2 | `POST …/bookings` (conductor → ON_SPOT); conductor Ticket tab | See below | e4-api "conductor sells an on-spot ticket…"; integration S2 | Pass |
| FR-11 | Conductor stop check-in (no GPS) | E4, E3, E2 | `POST …/location`; E3 stale filter + ordered queue; trip state manager | See below | e4-api check-in (2); e3 stale tests; integration S3 | Pass |
| FR-12 | Conductor live feedback → disruption event | E4, E3, E1, E2 | `POST …/feedback`; E3 opens / merges event; operator approval | See below | e4-api breakdown e2e; e3-with-database breakdown; integration S1 | Pass |
| FR-13 | Operator view of offline bookings, location, feedback | E4, E2 | dashboard (`on_spot_seats`, `last_location`, `pending_feedback`), WS `/ws/operator/dashboard` | See below | integration S2, S3; e4-api dashboard + feedback | Pass |

### Acceptance criteria for FR-10..FR-13 (promised in D2)

- **FR-10 Conductor on-spot booking**
  1. A conductor can sell a seat only on a trip assigned to them (otherwise 403).
  2. The booking is stored with channel ON_SPOT and the conductor's id. The fare is the route's base fare (D4).
  3. On-spot and online share one seat inventory: when both ask for the same seat, one gets 201 and the other 409 SEAT_TAKEN (NFR-08).
  4. It takes 4 user actions or fewer. The conductor screen needs 3: open trip, tap seat, Issue ticket.
  5. Without network the ticket is queued on the phone and sent later. Resending it never creates a second booking (`client_request_id`).
- **FR-11 Stop check-in**
  1. The check-in names a stop on the trip's route; any other stop gets 422 INVALID_STOP.
  2. A new check-in at a stop earlier than the last one gets 422 INVALID_STOP.
  3. A resent old check-in (lower or equal `seq_no`) gets 200 `{ accepted: false, reason: STALE }` and changes nothing.
  4. The response gives `delay_min`. The trip becomes RUNNING, or DELAYED when more than 5 min late (D4), and COMPLETED on arrival at the last stop.
  5. Passengers and the operator receive `trip.location.updated` within 2 s.
- **FR-12 Live feedback and disruption event**
  1. The conductor can send DELAY, BREAKDOWN, OVERCROWDED, ROAD_BLOCK or ON_TIME for an assigned trip. The answer is 202 with `feedback_id`, and the operator gets `feedback.alert`.
  2. DELAY and BREAKDOWN open one disruption event. A repeated report merges into the open event. Other types are alert-only.
  3. A breakdown moves a RUNNING or DELAYED trip to BREAKDOWN (D14).
  4. When the operator approves, the reschedule runs. If no solution is found, the event is marked NO_FEASIBLE and the old schedule stays.
- **FR-13 Operator view**
  1. For every trip of the day the dashboard shows seats sold, how many of them were on-spot, the last check-in (stop and time), and status and delay.
  2. Unread feedback and pending events are listed with Mark read, Approve and Dismiss actions.
  3. New check-ins, feedback and schedule changes appear without reloading the page (WebSocket, with 10 s polling as fallback).

## Non-functional requirements

| Req | Target | How it is checked | Measured | Result |
|---|---|---|---|---|
| NFR-01 | Scheduling decision within 5 s | integration S1: time from approve to RESOLVED; e1 "50 trips and 20 buses well under 1 s" | 32–45 ms end to end (3 runs) | Pass |
| NFR-02 | Commit all related updates or leave the previous state | e2 "all-or-nothing…", "event not IN_PROGRESS -> whole commit rolled back"; integration S5 (unchanged rows compared) | — | Pass |
| NFR-03 | 0 bus, driver or platform overlaps after validation | integration S1, S4 run E1's validator over the stored day; DB exclusion constraints | 0 overlaps | Pass |
| NFR-04 | Dashboard reflects committed change within 2 s | integration S1: approve → `schedule.changed` on operator socket; e4-api WebSocket "< 2 s" | 32–45 ms | Pass |
| NFR-05 | Role-based access for protected operations | integration S7 (24 protected calls: 401 without login, 403 for wrong role); e4-api RBAC (11 cases) | 100 % refused | Pass |
| NFR-06 | Predefined disruption handled in ≤ 3 user actions / screens | Operator: dashboard (already open, alert shown live) → **Approve** = 1 action. Conductor: Report tab → Bus breakdown → confirm = 3. Checked by the headless-Chrome run of Phase 6 and by integration S1 | 1 (operator) | Pass |
| NFR-07 | Modify only affected / dependent trips | integration S1 (changed rows = 1, 2, 5 only; driver and times kept), S4 (1, 2, 5 only) | exact | Pass |
| NFR-08 | No double sale across channels | e3 50 simultaneous requests (fake + real DB); e4-api 20 simultaneous over HTTP; integration S2 | exactly 1 success | Pass |

## Handbook 4.20 test plan

| Planned test | Where |
|---|---|
| E1: overlap boundaries, heap ordering, BFS propagation, no-feasible | `e1-scheduling.test.js` |
| E2: constraint, rollback, duplicate-seat tests | `e2-database.test.js` |
| E3: ~50 simultaneous requests for one seat, stale check-in, priority order | `e3-concurrency.test.js`, `e3-with-database.test.js` |
| E4: valid / invalid / unauthorised calls, WebSocket within 2 s | `e4-api.test.js`, `e4-unit.test.js` |
| Integration: breakdown end to end | `integration.test.js` S1 (+ S5 no-solution) |
| Integration: conductor on-spot ticket in ≤ 4 actions | Conductor screen: 3 actions; clicked through in headless Chrome (Phase 6) |

## Known limits

- The React screens have no automated component tests. They were checked by a scripted
  headless-Chrome run of every role (Phase 6) and by building them (`npm run build`).
- E3's lock and queue state lives in one backend process (handbook 4.20). Running several
  backend copies would need a shared lock service.
- After `npm run db:reset`, restart the backend. The stale-check-in filter remembers `seq_no` in
  memory and would treat the first new check-ins as old ones.
- Check-ins carry the phone's clock time. The sample trips are on 20 Nov 2026, so check-ins made
  on another day show 0 min delay (an early bus counts as on time).
