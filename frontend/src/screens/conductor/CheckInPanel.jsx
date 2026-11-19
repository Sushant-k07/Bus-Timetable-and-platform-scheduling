// CheckInPanel.jsx: stop check-in (replaces GPS, FR-11). One big button
// for the expected next action (depart / arrive at the next stop), the
// route line with the bus marker, and a fallback list for a stop that was
// skipped.

import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import RouteLine from '../../components/RouteLine.jsx';
import { MapPin } from '../../components/icons/index.jsx';
import { position } from '../../components/routeProgress.js';

// CheckInPanel: trip carries the effective last check-in (server or queued);
// next = { stop, event } or null; onCheckIn(stop, event).
export default function CheckInPanel({ trip, next, active, onCheckIn }) {
  const pos = position(trip.stops, trip.last_location);
  // later: stops after the next one, offered when a stop was skipped.
  const nextIndex = next ? trip.stops.findIndex((s) => s.stop_id === next.stop.stop_id) : -1;
  const later = next ? trip.stops.slice(nextIndex + 1) : [];
  const lastId = trip.stops.at(-1).stop_id;
  return (
    <div className="stack">
      <Button variant="primary" size="lg" block icon={MapPin} className="c-bigbtn" disabled={!active || !next}
        onClick={() => onCheckIn(next.stop, next.event)}>
        {next ? `${next.event === 'ARRIVED' ? 'Arrived at' : 'Departed'} ${next.stop.stop_name}` : 'All stops checked in'}
      </Button>
      <Card title="Route" subtitle={pos < 0 ? 'Not started yet' : undefined}>
        <RouteLine trip={trip} />
      </Card>
      {active && later.length > 0 && (
        <details className="card c-skip">
          <summary>Missed a stop? Check in further along</summary>
          <ul className="c-skip-list">
            {later.map((s) => (
              <li key={s.stop_id}>
                <span>{s.stop_name}</span>
                <span className="row">
                  <Button size="lg" onClick={() => onCheckIn(s, 'ARRIVED')}>Arrived</Button>
                  {s.stop_id !== lastId && <Button size="lg" onClick={() => onCheckIn(s, 'DEPARTED')}>Departed</Button>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
