# REST API and WebSocket (E4)

Base URL in development: `http://localhost:4000` (the frontend dev server proxies `/api`).
All bodies are JSON. Errors always look like `{ "error": "CODE", "message": "..." }`
(plus `field` for 400 input errors).

**Login.** `POST /api/auth/login` returns `{ token, user }`. Send `Authorization: Bearer <token>`
on every protected call. The token lasts 8 hours. Sample accounts (password `password123`):
`operator@bus.local`, `conductor1@bus.local` (trips 1, 2, 5), `conductor2@bus.local` (trips 3, 6),
`anil@example.com`, `priya@example.com`, `kiran@example.com`. Sample trips run on 2026-11-20.

Status codes: 400 invalid input · 401 not logged in · 403 wrong role / not your trip ·
404 not found · 409 conflict (SEAT_TAKEN, RESOURCE_OVERLAP, INVALID_TRIP_STATE, ...) ·
422 INVALID_SEAT / INVALID_STOP · 503 DATABASE_UNAVAILABLE / LOCK_TIMEOUT.

Source column: **H** = handbook 4.19, **S4** = S4 portfolio (D3), **+** = added in Phase 5 (D19).

## Accounts

| Method | Path | Who | Body / query | Response | Src |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | anyone | `{ email, password }` | 200 `{ token, user }` · 401 INVALID_CREDENTIALS | + |
| POST | `/api/auth/register` | anyone | `{ name, email, password (8+) }` | 201 `{ token, user }` (PASSENGER) · 409 EMAIL_TAKEN | + |
| GET | `/api/auth/me` | logged in | | 200 `{ user }` | + |
| GET | `/api/health` | anyone | | 200 `{ status, database }` | + |

## Passenger

| Method | Path | Who | Body / query | Response | Src |
|---|---|---|---|---|---|
| GET | `/api/stops` | anyone | | 200 `[{ stop_id, name, city }]` | + |
| GET | `/api/routes` | anyone | `?from=stop_id&to=stop_id&date=YYYY-MM-DD` | 200 `[{ trip_id, route_name, dep, arr, available_seats, capacity, fare, status, delay_min, next_available }]`; for a full trip `next_available` = `{ trip_id, dep }` of the next later trip with seats, or null (FR-08) | S4 |
| GET | `/api/trips/{id}/seats` | logged in | | 200 `[{ seat_no, status: FREE\|BOOKED }]` | S4 |
| GET | `/api/trips/{id}/status` | logged in | | 200 trip with `status, delay_min, last_location, stops[], seats_available, ...` (poll every 10 s if WebSocket is down) | S4 |
| POST | `/api/trips/{id}/bookings` | passenger (ONLINE) / assigned conductor (ON_SPOT) | `{ seat_no, passenger_name?, channel?, client_request_id }` | 201 `{ booking_id, status: CONFIRMED, seat_no, fare }` · 200 same booking on resend · 409 SEAT_TAKEN · 422 INVALID_SEAT | H |
| GET | `/api/bookings/mine` | passenger | | 200 own bookings with trip times | + |
| POST | `/api/bookings/{id}/cancel` | passenger (own) / operator | | 200 `{ booking_id, status: CANCELLED }` | + |

## Conductor (only trips assigned to them)

| Method | Path | Body / query | Response | Src |
|---|---|---|---|---|
| GET | `/api/conductor/trips` | `?date=` | 200 own trips of the day | + |
| POST | `/api/trips/{id}/location` | `{ stop_id, event: ARRIVED\|DEPARTED, reported_at, seq_no }` | 200 `{ accepted: true, delay_min, trip_status }` · 200 `{ accepted: false, reason: STALE }` · 422 INVALID_STOP · 409 TRIP_NOT_ACTIVE | H |
| POST | `/api/trips/{id}/feedback` | `{ type: DELAY\|BREAKDOWN\|OVERCROWDED\|ROAD_BLOCK\|ON_TIME, remark?, client_request_id }` | 202 `{ feedback_id, event_id, duplicate }`; alert pushed to operator | H |

## Operator

| Method | Path | Body / query | Response | Src |
|---|---|---|---|---|
| GET | `/api/operator/dashboard` | `?date=` | 200 `{ active_trips, disruptions, pending_approvals, pending_feedback, counts, trips }` | S4 |
| GET | `/api/disruptions` | `?status=PENDING,IN_PROGRESS` | 200 events | + |
| POST | `/api/disruptions` | `{ trip_id, type: DELAY\|BREAKDOWN, delay_min? }` | 201 `{ event_id, status, merged }` | + |
| POST | `/api/disruptions/{id}/approve` | | 202 `{ event_id, status: IN_PROGRESS }`; result arrives as `schedule.changed` / `disruption.updated` | H |
| POST | `/api/disruptions/{id}/dismiss` | | 200 `{ event_id, status: DISMISSED }` | + |
| GET | `/api/operator/feedback` | `?ack_status=PENDING` | 200 feedback list | + |
| POST | `/api/feedback/{id}/ack` | | 200 `{ feedback_id, ack_status }` | + |
| POST | `/api/trips/{id}/cancel` | | 200 `{ trip_id, status: CANCELLED, bookings_cancelled }` | + |
| GET | `/api/operator/trips` | `?date=` | 200 trips of the day | + |
| POST | `/api/operator/trips` | `{ route_id, bus_id, driver_id, conductor_id?, platform_id?, sched_dep, sched_arr }` | 201 `{ trip_id }` · 409 RESOURCE_OVERLAP / PLATFORM_OVERLAP | + |
| PATCH | `/api/operator/trips/{id}` | any of `bus_id, driver_id, conductor_id, platform_id, sched_dep, sched_arr` | 200 trip detail · 409 on clash | + |
| GET / POST | `/api/operator/{buses\|drivers\|platforms\|stops}` | fields of that table | 200 list / 201 row | + |
| PATCH | `/api/operator/{buses\|drivers\|platforms\|stops}/{id}` | fields to change (e.g. `status`) | 200 row | + |
| GET / POST | `/api/operator/routes` | `{ name, source_stop_id, destination_stop_id, distance_km?, base_fare, stops: [{ stop_id, sched_offset_min }] }` | 200 list / 201 `{ route_id }` | + |
| PATCH | `/api/operator/routes/{id}` | fields to change, optionally `stops` | 200 `{ route_id }` | + |
| GET / POST | `/api/operator/conductors` | `{ name, email, password }` | 200 list / 201 `{ user_id, conductor_id }` | + |
| PATCH | `/api/operator/conductors/{id}` | `{ status: ACTIVE\|INACTIVE }` | 200 | + |

## WebSocket

Connect to `ws://localhost:4000/ws/trip/{trip_id}?token=<JWT>` (any logged-in user) or
`ws://localhost:4000/ws/operator/dashboard?token=<JWT>` (operator only). Refused with HTTP 401 / 403 / 404.
Every message: `{ "event": "...", "trip_id": 1, "payload": { ... }, "sent_at": "..." }`.

| Event | Sent to | When |
|---|---|---|
| `subscribed` | the new connection | right after connecting |
| `trip.location.updated` | trip + operator | accepted check-in (`stop_id, event, delay_min, trip_status`) |
| `trip.status.changed` | trip + operator | RUNNING / DELAYED / BREAKDOWN / COMPLETED / CANCELLED |
| `trip.seats.updated` | trip + operator | seat booked or freed |
| `schedule.changed` | trip + operator | committed reschedule or operator edit (changed fields) |
| `feedback.alert` | operator | new conductor feedback |
| `disruption.updated` | operator | event raised, approved, resolved, NO_FEASIBLE, dismissed |
