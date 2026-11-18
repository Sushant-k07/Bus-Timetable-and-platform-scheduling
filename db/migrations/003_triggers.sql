-- 003_triggers.sql  (E2)
-- Rules that need to look at another table, so a CHECK constraint cannot do
-- them. Each trigger raises an error whose MESSAGE is a short code
-- (e.g. INVALID_STOP) so the JavaScript side can map it to an API error.

-- ---------------------------------------------------------------------------
-- set_updated_at: stamps updated_at with the current time on every UPDATE.
-- Why: the dashboard and polling (GET /api/trips/{id}/status) need to know
-- when a trip or disruption last changed.
-- ---------------------------------------------------------------------------
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trips_set_updated_at
  BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER disruption_events_set_updated_at
  BEFORE UPDATE ON disruption_events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- check_booking_seat: a new or moved booking must use a real seat on the
-- trip's bus, and new bookings are only sold on trips that can still carry
-- passengers.
-- Why: seat_no 55 on a 40-seat bus, or a ticket on a cancelled trip, would
-- be invalid data even if the API forgot to check.
-- ---------------------------------------------------------------------------
CREATE FUNCTION check_booking_seat() RETURNS trigger AS $$
DECLARE
  v_capacity INTEGER;
  v_status   VARCHAR(20);
BEGIN
  SELECT b.capacity, t.status INTO v_capacity, v_status
  FROM trips t JOIN buses b ON b.bus_id = t.bus_id
  WHERE t.trip_id = NEW.trip_id;

  IF NEW.seat_no > v_capacity THEN
    RAISE EXCEPTION 'INVALID_SEAT'
      USING DETAIL = format('Seat %s does not exist; bus has %s seats', NEW.seat_no, v_capacity);
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status = 'CONFIRMED'
     AND v_status NOT IN ('SCHEDULED', 'RUNNING', 'DELAYED') THEN
    RAISE EXCEPTION 'TRIP_NOT_BOOKABLE'
      USING DETAIL = format('Trip %s is %s', NEW.trip_id, v_status);
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER bookings_check_seat
  BEFORE INSERT OR UPDATE OF trip_id, seat_no ON bookings
  FOR EACH ROW EXECUTE FUNCTION check_booking_seat();

-- ---------------------------------------------------------------------------
-- check_location_stop: a check-in must name a stop that is on the trip's
-- route (handbook 4.19: 422 INVALID_STOP).
-- Why: the "earlier than the last check-in" part is E3's stale filter; this
-- trigger guarantees that at least the stop itself is valid.
-- ---------------------------------------------------------------------------
CREATE FUNCTION check_location_stop() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM trips t JOIN route_stops rs ON rs.route_id = t.route_id
    WHERE t.trip_id = NEW.trip_id AND rs.stop_id = NEW.stop_id
  ) THEN
    RAISE EXCEPTION 'INVALID_STOP'
      USING DETAIL = format('Stop %s is not on the route of trip %s', NEW.stop_id, NEW.trip_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER location_updates_check_stop
  BEFORE INSERT ON location_updates
  FOR EACH ROW EXECUTE FUNCTION check_location_stop();
