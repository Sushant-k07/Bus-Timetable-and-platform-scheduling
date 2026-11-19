// RouteLine.jsx: the stop line: dots joined by a vertical line, passed stops
// filled, the next stop highlighted, and a small bus marker on the stop the
// bus is at, or between two stops once it has left. Upcoming stops show
// the expected time when the trip is running late.
import { Bus } from './icons/index.jsx';
import { routeProgress } from './routeProgress.js';
import { fmtTime } from '../lib/format.js';
import './RouteLine.css';

const STATE_TEXT = { passed: 'passed', current: 'bus is here', next: 'next stop', upcoming: '' };

// expected: scheduled time + delay, for stops still ahead.
const expected = (at, delay) => new Date(new Date(at).getTime() + delay * 60000);

// RouteLine: trip = { stops: [{ stop_id, stop_name, sched_at }], last_location, delay_min }.
// `actions(stop, i)` may return buttons for a stop (conductor screen).
export default function RouteLine({ trip, actions }) {
  const { busStop, moving, stopState } = routeProgress(trip.stops, trip.last_location);
  return (
    <ol className="routeline" aria-label="Route stops">
      {trip.stops.map((s, i) => {
        const state = stopState(i);
        const ahead = state === 'next' || state === 'upcoming';
        const late = ahead && trip.delay_min > 0;
        return (
          <li key={s.stop_id} className={`rl-stop rl-${state} ${i === trip.stops.length - 1 ? 'rl-last' : ''}`}>
            <span className="rl-track" aria-hidden="true">
              <span className="rl-dot">{i === busStop && !moving && <Bus size={14} />}</span>
              {i === busStop && moving && <span className="rl-bus-moving"><Bus size={14} /></span>}
            </span>
            <div className="rl-body">
              <div className="rl-name">
                {s.stop_name}
                {STATE_TEXT[state] && <span className={`rl-tag rl-tag-${state}`}>{STATE_TEXT[state]}</span>}
              </div>
              <div className="rl-time num">
                <span className={late ? 'rl-struck' : ''}>{fmtTime(s.sched_at)}</span>
                {late && <span className="rl-expected"> expected {fmtTime(expected(s.sched_at, trip.delay_min))}</span>}
                {i === busStop && trip.last_location && (
                  <span className="muted"> · {trip.last_location.event === 'ARRIVED' ? 'arrived' : 'left'} {fmtTime(trip.last_location.reported_at)}</span>
                )}
              </div>
            </div>
            {actions && <div className="rl-actions">{actions(s, i)}</div>}
          </li>
        );
      })}
    </ol>
  );
}
