// TripListItem.jsx: one assigned trip in the conductor's list: departure
// time, route, status, seats sold and the last check-in. The whole row is
// one large button.

import { fmtTime } from '../../lib/format.js';
import Chip from '../../components/Chip.jsx';
import { Arrow, Bus, MapPin, Users } from '../../components/icons/index.jsx';

// TripListItem: trip = a row of GET /api/conductor/trips; onOpen opens it.
export default function TripListItem({ trip, onOpen }) {
  return (
    <li>
      <button type="button" className="c-tripitem lift" onClick={onOpen}
        aria-label={`Trip ${trip.trip_id}, ${fmtTime(trip.sched_dep)} ${trip.route_name}, ${trip.status.toLowerCase()}`}>
        <span className="c-tripitem-time mono">{fmtTime(trip.sched_dep)}</span>
        <span className="c-tripitem-body">
          <span className="c-tripitem-route">{trip.route_name}</span>
          <span className="c-tripitem-meta num">
            <span><Bus size={14} />{trip.registration_no}</span>
            <span><Users size={14} />{trip.booked_seats}/{trip.capacity}</span>
            {trip.last_location && <span><MapPin size={14} />{trip.last_location.stop_name}</span>}
          </span>
          <Chip status={trip.status} delay={trip.delay_min} />
        </span>
        <Arrow size={20} className="c-tripitem-go" />
      </button>
    </li>
  );
}
