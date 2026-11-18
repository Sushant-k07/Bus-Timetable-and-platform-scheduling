-- 001_sample_data.sql  (E2)
-- Small, realistic sample network (Hubballi-Dharwad) for development and tests.
-- IDs are written explicitly so tests and examples can refer to them; the
-- identity counters are moved past them at the end.
-- All trips are on 2026-11-20 (IST) and are conflict-free.
--
-- Passwords: every sample account has the password "password123" (scrypt
-- hash, see backend/src/e4-web/passwords.js). For development only.

INSERT INTO users (user_id, name, email, role, password_hash) VALUES
  (1, 'Control Room Operator', 'operator@bus.local',   'OPERATOR',  'scrypt$7fbb8963ceb2cbf04002fa7934beac93$15f652d112ec46f08394d301f662f0439fc12123353b8eab0c991c4c672c0bf9771b71fdfbc7ed11db9e73d5b248e015e02f51c696e08a16f6340f27d36a551e'),
  (2, 'Ravi Patil',            'conductor1@bus.local', 'CONDUCTOR', 'scrypt$b8b04dc9380df27cd0c2c545c1408691$07cec196e21b5a6f7641d93260e98c2d6220af367a884db9ec43b3bd3f20464ef40c8a3d7a30df135e262d2f82cd188160606b62626c40cd53310e5a2220c79e'),
  (3, 'Meena Kulkarni',        'conductor2@bus.local', 'CONDUCTOR', 'scrypt$29f215513b1c9e048591c0c72ea3a89c$cc74a4acefb42d51f06f8b9f9267f32214853fa159f3b613bf20883c61a8670ba47ad3774086249748ff1bfb93f3513656fd62b0724a3716ce89ab6ef37bf755'),
  (4, 'Anil Desai',            'anil@example.com',     'PASSENGER', 'scrypt$755538cfd10717fbc09bd5c84db29fac$bbcadb68d9891ed001efda46b361383da540e696877e95a6c940a0910a8457d4c057e652016bb5665a51497e35ad64ca631f9dcc2cf6cc0b2d43da90de762db8'),
  (5, 'Priya Hegde',           'priya@example.com',    'PASSENGER', 'scrypt$0018697dbcb1247c164eda2c22efdb21$59842337aeed4e97c8f4491f86507ad97ec3538559c3df53700514ee8c90b5ab75f828afa2268b9a69f1bbde4499a17c72a1b8f5ee1cfe408c4d594a84a4040d'),
  (6, 'Kiran Joshi',           'kiran@example.com',    'PASSENGER', 'scrypt$3477d9ca9db34f989772f7240209fdc6$71d097705ae70b6664e44f4c7cd6d6edd584fa31d258b80fe44856a8ae124f0695174c717499e1a10b9c14f238377a579d64e01adda5bea3d5d3012a87101cfc');

INSERT INTO conductors (conductor_id, user_id, status) VALUES
  (1, 2, 'ACTIVE'),
  (2, 3, 'ACTIVE');

INSERT INTO stops (stop_id, name, city) VALUES
  (1, 'Hubballi CBT',     'Hubballi'),
  (2, 'Unkal Lake',       'Hubballi'),
  (3, 'Vidyanagar (KLE Tech)', 'Hubballi'),
  (4, 'Navanagar',        'Hubballi'),
  (5, 'Dharwad CBT',      'Dharwad'),
  (6, 'Gokul Road',       'Hubballi'),
  (7, 'Hubballi Airport', 'Hubballi');

INSERT INTO routes (route_id, name, source_stop_id, destination_stop_id, distance_km, base_fare) VALUES
  (1, 'R1 Hubballi - Dharwad', 1, 5, 21.0, 35.00),
  (2, 'R2 Dharwad - Hubballi', 5, 1, 21.0, 35.00),
  (3, 'R3 Hubballi - Airport', 1, 7,  8.5, 20.00);

INSERT INTO route_stops (route_id, stop_order, stop_id, sched_offset_min) VALUES
  (1, 1, 1,  0), (1, 2, 2, 10), (1, 3, 3, 18), (1, 4, 4, 30), (1, 5, 5, 45),
  (2, 1, 5,  0), (2, 2, 4, 15), (2, 3, 3, 27), (2, 4, 2, 35), (2, 5, 1, 45),
  (3, 1, 1,  0), (3, 2, 6, 20), (3, 3, 7, 45);

INSERT INTO buses (bus_id, registration_no, bus_type, capacity, status) VALUES
  (1, 'KA-25-F-1001', 'ORDINARY', 40, 'ACTIVE'),
  (2, 'KA-25-F-1002', 'ORDINARY', 40, 'ACTIVE'),
  (3, 'KA-25-F-1003', 'EXPRESS',  50, 'ACTIVE'),
  (4, 'KA-25-F-1004', 'MINI',     30, 'ACTIVE'),       -- spare, free all day
  (5, 'KA-25-F-1005', 'ORDINARY', 40, 'MAINTENANCE');  -- not usable

INSERT INTO drivers (driver_id, name, employee_no, status) VALUES
  (1, 'Suresh Naik',     'DRV-101', 'ACTIVE'),
  (2, 'Mahesh Gouda',    'DRV-102', 'ACTIVE'),
  (3, 'Basavaraj Angadi','DRV-103', 'ACTIVE'),
  (4, 'Imran Sheikh',    'DRV-104', 'ACTIVE'),   -- spare
  (5, 'Prakash Rao',     'DRV-105', 'ON_LEAVE');

INSERT INTO platforms (platform_id, platform_code, status) VALUES
  (1, 'P1', 'ACTIVE'),
  (2, 'P2', 'ACTIVE'),
  (3, 'P3', 'ACTIVE');

-- Bus 1 / driver 1 run trips 1 -> 2 -> 5; bus 2 / driver 2 run trips 3 -> 6.
INSERT INTO trips (trip_id, route_id, bus_id, driver_id, conductor_id, platform_id, sched_dep, sched_arr) VALUES
  (1, 1, 1, 1, 1,    1, '2026-11-20 08:00+05:30', '2026-11-20 08:45+05:30'),
  (2, 2, 1, 1, 1,    2, '2026-11-20 09:00+05:30', '2026-11-20 09:45+05:30'),
  (3, 1, 2, 2, 2,    1, '2026-11-20 08:30+05:30', '2026-11-20 09:15+05:30'),
  (4, 3, 3, 3, NULL, 3, '2026-11-20 08:15+05:30', '2026-11-20 09:00+05:30'),
  (5, 1, 1, 1, 1,    1, '2026-11-20 10:00+05:30', '2026-11-20 10:45+05:30'),
  (6, 2, 2, 2, 2,    2, '2026-11-20 09:30+05:30', '2026-11-20 10:15+05:30');

INSERT INTO trip_dependency (prev_trip_id, next_trip_id, min_turnaround_min) VALUES
  (1, 2, 10),
  (2, 5, 10),
  (3, 6, 10);

-- Trip 1: seat 1 online, seat 2 on-spot, seat 3 was cancelled (so it can be resold).
INSERT INTO bookings (booking_id, trip_id, seat_no, user_id, passenger_name, channel, conductor_id, fare, status, client_request_id) VALUES
  (1, 1, 1, 4,    'Anil Desai',  'ONLINE',  NULL, 35.00, 'CONFIRMED', 'seed-booking-1'),
  (2, 1, 2, NULL, 'Walk-in 1',   'ON_SPOT', 1,    35.00, 'CONFIRMED', 'seed-booking-2'),
  (3, 1, 3, 5,    'Priya Hegde', 'ONLINE',  NULL, 35.00, 'CANCELLED', 'seed-booking-3');

-- Move every identity counter past the explicit IDs above.
SELECT setval(pg_get_serial_sequence('users', 'user_id'),           (SELECT max(user_id) FROM users));
SELECT setval(pg_get_serial_sequence('conductors', 'conductor_id'), (SELECT max(conductor_id) FROM conductors));
SELECT setval(pg_get_serial_sequence('stops', 'stop_id'),           (SELECT max(stop_id) FROM stops));
SELECT setval(pg_get_serial_sequence('routes', 'route_id'),         (SELECT max(route_id) FROM routes));
SELECT setval(pg_get_serial_sequence('buses', 'bus_id'),            (SELECT max(bus_id) FROM buses));
SELECT setval(pg_get_serial_sequence('drivers', 'driver_id'),       (SELECT max(driver_id) FROM drivers));
SELECT setval(pg_get_serial_sequence('platforms', 'platform_id'),   (SELECT max(platform_id) FROM platforms));
SELECT setval(pg_get_serial_sequence('trips', 'trip_id'),           (SELECT max(trip_id) FROM trips));
SELECT setval(pg_get_serial_sequence('bookings', 'booking_id'),     (SELECT max(booking_id) FROM bookings));
