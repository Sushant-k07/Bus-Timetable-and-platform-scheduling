-- 002_indexes.sql  (E2)
-- Indexes for the queries the other engines run often (handbook 4.18:
-- "indexes ... fast search queries"). Primary keys, UNIQUE columns and the
-- exclusion constraints already create their own indexes, so they are not
-- repeated here. (bus_id, time) and (driver_id, time) are covered by the
-- gist indexes behind trips_no_bus_overlap / trips_no_driver_overlap.

-- Passenger search (FR-01): trips of a route on a given day.
CREATE INDEX trips_route_dep_idx ON trips (route_id, sched_dep);

-- Platform allocation (E1 colouring) and conductor "my trips" screen.
CREATE INDEX trips_platform_dep_idx  ON trips (platform_id, sched_dep);
CREATE INDEX trips_conductor_dep_idx ON trips (conductor_id, sched_dep);

-- E1 snapshot: all trips overlapping a time window.
CREATE INDEX trips_dep_idx ON trips (sched_dep);

-- Search by stop: "which routes pass through stop X?"
-- (UNIQUE (route_id, stop_id) starts with route_id, so it cannot help here.)
CREATE INDEX route_stops_stop_idx ON route_stops (stop_id);

-- Delay propagation walks edges forward (PK covers prev_trip_id) and
-- sometimes backward.
CREATE INDEX trip_dependency_next_idx ON trip_dependency (next_trip_id);

-- Seat map and booking counts per trip (all statuses), passenger "my bookings".
CREATE INDEX bookings_trip_idx ON bookings (trip_id);
CREATE INDEX bookings_user_idx ON bookings (user_id) WHERE user_id IS NOT NULL;

-- Operator dashboard: unacknowledged feedback and open disruptions.
CREATE INDEX feedback_trip_idx    ON feedback (trip_id);
CREATE INDEX feedback_pending_idx ON feedback (created_at) WHERE ack_status = 'PENDING';
CREATE INDEX disruption_events_status_idx ON disruption_events (status);
