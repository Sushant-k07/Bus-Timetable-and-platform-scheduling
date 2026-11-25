// TripsBoard.jsx: the day's trips as a departure board: times, route, bus,
// driver, conductor, platform, status, last check-in, seats (with on-spot
// sales, FR-13) and a cancel action.

import { fmtTime } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import Table from '../../components/Table.jsx';
import { XCircle } from '../../components/icons/index.jsx';

const DONE = ['COMPLETED', 'CANCELLED'];

// TripsBoard: trips = dashboard trips; onCancel(trip).
export default function TripsBoard({ trips, onCancel, className = '' }) {
  const columns = [
    { key: 'dep', label: 'Dep / arr', mono: true, render: (t) => <><div>{fmtTime(t.sched_dep)}</div><div className="board-sub">{fmtTime(t.sched_arr)}</div></> },
    { key: 'route', label: 'Route', render: (t) => <><div>{t.route_name}</div><div className="muted small num">Trip {t.trip_id}<span className="show-sm"> · {t.registration_no}</span></div></> },
    { key: 'bus', label: 'Bus', hideSm: true, render: (t) => <span className="num nowrap">{t.registration_no}</span> },
    { key: 'crew', label: 'Driver / conductor', hideSm: true, render: (t) => <><div>{t.driver_name}</div><div className="muted small">{t.conductor_name ?? 'No conductor'}</div></> },
    { key: 'pf', label: 'Pf', render: (t) => (t.platform_code ? <span className="platform">{t.platform_code}</span> : <span className="muted">–</span>) },
    { key: 'status', label: 'Status', render: (t) => <Chip status={t.status} delay={t.delay_min} /> },
    { key: 'last', label: 'Last stop', hideSm: true, render: (t) => (t.last_location ? <><div>{t.last_location.stop_name}</div><div className="muted small num">{t.last_location.event === 'ARRIVED' ? 'arrived' : 'left'} {fmtTime(t.last_location.reported_at)}</div></> : <span className="muted">–</span>) },
    { key: 'seats', label: 'Seats', align: 'right', render: (t) => <><div className="num strong">{t.booked_seats}/{t.capacity}</div>{t.on_spot_seats > 0 && <div className="muted small num nowrap">{t.on_spot_seats} on-spot</div>}</> },
    { key: 'act', label: <span className="sr-only">Actions</span>, align: 'right', render: (t) => !DONE.includes(t.status) && <Button variant="ghost" icon={XCircle} label={`Cancel trip ${t.trip_id}`} onClick={() => onCancel(t)} /> },
  ];
  return (
    <Card flush className={className} title="Departures" subtitle={`${trips.length} trips`}>
      <Table board stack className="ops-board" columns={columns} rows={trips} rowKey={(t) => t.trip_id} caption="Trips of the day"
        empty="No trips on this day. Sample trips run every day for a week from the last database reset." />
    </Card>
  );
}
