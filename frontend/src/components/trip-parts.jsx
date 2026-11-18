// trip-parts.jsx: pieces that show one trip, shared by passenger,
// conductor and operator screens.

import { Badge } from './ui.jsx';
import { delayText, fmtTime } from '../lib/format.js';

// SeatMap: clickable seats (2 + aisle + 3 per row). Booked seats cannot be
// picked. `seats` = [{ seat_no, status }] from GET /api/trips/{id}/seats.
export function SeatMap({ seats, picked, onPick }) {
  return (
    <div className="seats" aria-label="Seat map">
      {seats.map((s) => {
        const booked = s.status === 'BOOKED';
        return (
          <button
            key={s.seat_no}
            type="button"
            className={`seat ${booked ? 'booked' : ''} ${picked === s.seat_no ? 'picked' : ''}`}
            disabled={booked}
            aria-pressed={picked === s.seat_no}
            aria-label={`Seat ${s.seat_no}${booked ? ' (taken)' : ''}`}
            onClick={() => onPick(s.seat_no)}
          >
            {s.seat_no}
          </button>
        );
      })}
    </div>
  );
}

// TripHeader: route, times, status and delay of a trip.
export function TripHeader({ trip }) {
  return (
    <div className="row spread">
      <div>
        <h2>{trip.route_name}</h2>
        <div className="muted small">
          Trip {trip.trip_id} · {fmtTime(trip.sched_dep)}–{fmtTime(trip.sched_arr)} · Bus {trip.registration_no}
          {trip.platform_code ? ` · Platform ${trip.platform_code}` : ''}
        </div>
      </div>
      <div className="row">
        <Badge status={trip.status} />
        <span className="small">{delayText(trip.delay_min)}</span>
      </div>
    </div>
  );
}

// StopTimeline: the stops of the trip with scheduled times; stops up to the
// last check-in are marked passed, the current one highlighted.
export function StopTimeline({ trip, actions }) {
  const lastId = trip.last_location?.stop_id;
  const lastIndex = trip.stops.findIndex((s) => s.stop_id === lastId);
  return (
    <ol className="stops">
      {trip.stops.map((s, i) => (
        <li key={s.stop_id}>
          <span className={`dot ${i < lastIndex ? 'done' : ''} ${i === lastIndex ? 'here' : ''}`} />
          <div>
            <div>{s.stop_name}</div>
            <div className="muted small">
              due {fmtTime(s.sched_at)}
              {i === lastIndex && ` · ${trip.last_location.event.toLowerCase()} ${fmtTime(trip.last_location.reported_at)}`}
            </div>
          </div>
          <div>{actions?.(s, i, lastIndex)}</div>
        </li>
      ))}
    </ol>
  );
}
