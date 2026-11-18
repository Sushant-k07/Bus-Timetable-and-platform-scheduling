# Demo script (about 10 minutes)

Start-up, once:
```
docker compose up -d                 (Docker Desktop must be running)
cd backend  && npm run db:reset      fresh sample data
cd backend  && npm start             API + WebSocket on :4000  (start it AFTER db:reset)
cd frontend && npm run dev           open http://localhost:5173
```
Use three browser windows (one can be a private window, or a phone on the same network).
Logins: `operator@bus.local`, `conductor1@bus.local`, `anil@example.com`, all with password `password123`.
Set every date picker to **20 Nov 2026**.

| # | Who | Do this | Point out | Engines / req |
|---|---|---|---|---|
| 1 | Passenger | Search Hubballi CBT → Dharwad CBT, 20 Nov | Trips with times, free seats, fare | E4, E2 · FR-01 |
| 2 | Passenger | Choose seat on the 08:00 trip, pick seat 10, Book | Seat turns grey; booking number and fare | E4→E3→E2 · FR-02 |
| 3 | Conductor | My trips → 08:00 trip → Ticket → seat 10 | Seat is already taken: one seat inventory for both channels | E3 · NFR-08 |
| 4 | Conductor | Pick seat 11 → Issue ticket | 3 actions for an on-spot ticket | FR-10 |
| 5 | Operator | Dashboard | Trip 1 shows 4/40 seats, "2 on-spot" | FR-13 |
| 6 | Conductor | Stops → Departed at Hubballi CBT | Trip becomes RUNNING; operator and passenger pages update live | FR-11, NFR-04 |
| 7 | Conductor | Report → Bus breakdown → OK | Operator gets a red alert at once; trip shows BREAKDOWN | FR-12 |
| 8 | Operator | Approve | Trips 1, 2, 5 move to free buses in well under a second; trip 1 back to RUNNING; passenger page says "schedule changed" | E1 min-heap + greedy, E3 locks + EDF, E2 one transaction · FR-05, FR-09, NFR-01 |
| 9 | Operator | Raise event: trip 3, Delay, 30 min → Approve | Trip 6 (dependent, same bus) is pushed back; nothing else moves | E1 BFS · FR-06, NFR-07 |
| 10 | Operator | Timetable → trip 4 → set bus to the one trip 3 uses → Save | Refused: that bus is busy at that time | E1 / E2 overlap · FR-04 |
| 11 | Passenger | Try to open the operator dashboard (not possible from the passenger screen; the API answers 403) | Role-based access | NFR-05 |
| 12 | Conductor | Turn on aeroplane mode, tap Departed at the next stop, turn it off | "Saved on this phone", then sent automatically in order | Offline queue, sequence 3 |

Backup if anything goes wrong live: `cd backend && npm test` runs the same scenarios
(integration S1–S7) in about 30 seconds.
