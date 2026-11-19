// TripHeader.jsx: the current trip at a glance for the conductor: route,
// times, bus, status and the next stop to check in at.

import { fmtTime } from '../../lib/format.js';
import Chip from '../../components/Chip.jsx';
import { Bus, MapPin } from '../../components/icons/index.jsx';

// TripHeader: next = { stop, event } from nextCheckIn(), or null when done.
export default function TripHeader({ trip, next }) {
  return (
    <section className="card c-header" aria-label="Current trip">
      <div className="row spread">
        <span className="c-header-kicker num">Trip {trip.trip_id} · {fmtTime(trip.sched_dep)}–{fmtTime(trip.sched_arr)}</span>
        <Chip status={trip.status} delay={trip.delay_min} />
      </div>
      <h1>{trip.route_name}</h1>
      <div className="c-header-meta num"><Bus size={16} />{trip.registration_no}{trip.platform_code && ` · Platform ${trip.platform_code}`}</div>
      <div className="c-next">
        <MapPin size={20} />
        {next ? (
          <div>
            <div className="c-next-label">{next.event === 'ARRIVED' ? 'Next stop' : 'Leaving from'}</div>
            <div className="c-next-stop">{next.stop.stop_name} <span className="muted num">due {fmtTime(next.stop.sched_at)}</span></div>
          </div>
        ) : (
          <div><div className="c-next-label">Route finished</div><div className="c-next-stop">Arrived at the last stop</div></div>
        )}
      </div>
    </section>
  );
}
