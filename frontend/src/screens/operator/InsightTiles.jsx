// InsightTiles.jsx: two small bento tiles for the control room, computed
// from the dashboard data already loaded (no extra API calls):
//   StatusMixTile  how many of today's trips are in each state
//   SeatsTile      seats sold today, and how many were sold on-spot (FR-13)

import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import { chipFor } from '../../components/statusChip.js';

const ORDER = ['RUNNING', 'DELAYED', 'BREAKDOWN', 'SCHEDULED', 'COMPLETED', 'CANCELLED'];

// StatusMixTile: one row per status with its chip, count and a bar.
// The chip carries icon + text, so the bar colour is never the only signal.
export function StatusMixTile({ data, className = '' }) {
  const total = data.trips.length || 1;
  return (
    <Card title="Trip status" subtitle={`${data.trips.length} trips today`} className={className}>
      <ul className="mix">
        {ORDER.map((s) => {
          const n = data.counts[s] ?? 0;
          return (
            <li key={s} className="mix-row">
              <Chip status={s} />
              <span className="mix-track" aria-hidden="true"><span className={`mix-bar tone-${chipFor(s).tone}`} style={{ width: `${(n / total) * 100}%` }} /></span>
              <span className="mix-n num">{n}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// SeatsTile: share of seats sold on today's running and planned trips.
export function SeatsTile({ data, className = '' }) {
  const live = data.trips.filter((t) => t.status !== 'CANCELLED');
  const sold = live.reduce((a, t) => a + t.booked_seats, 0);
  const capacity = live.reduce((a, t) => a + t.capacity, 0) || 1;
  const onSpot = live.reduce((a, t) => a + (t.on_spot_seats ?? 0), 0);
  const pct = Math.round((sold / capacity) * 100);
  return (
    <Card title="Seats sold" subtitle="all trips today" className={className}>
      <div className="seats-big num">{pct}<span>%</span></div>
      <div className="seats-track" role="img" aria-label={`${sold} of ${capacity} seats sold`}><span style={{ width: `${pct}%` }} /></div>
      <dl className="seats-facts num">
        <div><dt>Sold</dt><dd>{sold} / {capacity}</dd></div>
        <div><dt>Online</dt><dd>{sold - onSpot}</dd></div>
        <div><dt>On-spot</dt><dd>{onSpot}</dd></div>
      </dl>
    </Card>
  );
}
