// Timetable.jsx: the operator's timetable for a day. Click a trip to change
// its bus, driver, conductor (assignment, handbook 4.20), platform or
// times, or add a new trip. The editor opens in a drawer; the server
// refuses anything that clashes (409 RESOURCE_OVERLAP / PLATFORM_OVERLAP).

import { useCallback, useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { fmtTime } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import Table from '../../components/Table.jsx';
import { Field, Notice } from '../../components/Feedback.jsx';
import { Plus } from '../../components/icons/index.jsx';
import TripEditor from './TripEditor.jsx';

// Timetable: date / setDate shared with the dashboard.
export default function Timetable({ date, setDate }) {
  const [trips, setTrips] = useState(null);
  const [lists, setLists] = useState(null);
  const [editing, setEditing] = useState(null); // a trip, 'new' or null
  const [error, setError] = useState(null);

  const load = useCallback(() => get(`/api/operator/trips?date=${date}`).then(setTrips).catch(setError), [date]);
  useEffect(() => { setTrips(null); load(); }, [load]);
  useEffect(() => {
    Promise.all(['routes', 'buses', 'drivers', 'platforms', 'conductors'].map((t) => get(`/api/operator/${t}`)))
      .then(([routes, buses, drivers, platforms, conductors]) => setLists({ routes, buses, drivers, platforms, conductors }))
      .catch(setError);
  }, []);

  const columns = [
    { key: 'time', label: 'Time', mono: true, render: (t) => `${fmtTime(t.sched_dep)}–${fmtTime(t.sched_arr)}` },
    { key: 'trip', label: 'Trip', render: (t) => <span className="num">{t.trip_id}</span> },
    { key: 'route', label: 'Route', render: (t) => t.route_name },
    { key: 'bus', label: 'Bus', render: (t) => <span className="num nowrap">{t.registration_no}</span> },
    { key: 'driver', label: 'Driver', hideSm: true, render: (t) => t.driver_name },
    { key: 'cond', label: 'Conductor', render: (t) => t.conductor_name ?? <span className="muted">Not assigned</span> },
    { key: 'pf', label: 'Pf', render: (t) => (t.platform_code ? <span className="platform">{t.platform_code}</span> : <span className="muted">–</span>) },
    { key: 'status', label: 'Status', render: (t) => <Chip status={t.status} delay={t.delay_min} /> },
  ];

  return (
    <div className="stack">
      <div className="page-head">
        <div><h1>Timetable</h1><p>Assign buses, drivers, conductors and platforms. Clashes are refused.</p></div>
        <div className="row end">
          <Field label="Day"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Button variant="primary" icon={Plus} disabled={!lists} onClick={() => setEditing('new')}>Add trip</Button>
        </div>
      </div>
      <Notice kind="error">{errorText(error)}</Notice>
      <Card flush>
        <Table board stack className="tt-board" columns={columns} rows={trips ?? []} loading={!trips && !error} rowKey={(t) => t.trip_id}
          onRowClick={setEditing} selectedKey={editing?.trip_id} caption="Timetable, click a trip to edit"
          empty="No trips on this day. Sample trips run every day for a week from the last database reset." />
      </Card>
      {lists && (
        <TripEditor key={editing === 'new' ? 'new' : editing?.trip_id ?? 'none'} trip={editing} date={date} lists={lists}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </div>
  );
}
