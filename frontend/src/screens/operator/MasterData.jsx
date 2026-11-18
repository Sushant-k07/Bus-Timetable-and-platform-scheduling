// MasterData.jsx: operator manages buses, drivers, platforms, stops,
// conductor logins and routes (handbook 4.20 "manage master data").
// Nothing is deleted: a resource is retired by changing its status.

import { useCallback, useEffect, useState } from 'react';
import { get, patch, post } from '../../lib/api.js';
import { Field, Message, Tabs, errorText, useToast } from '../../components/ui.jsx';

// What each simple list shows and asks for when adding.
const TABLES = {
  buses: {
    id: 'bus_id', title: 'Buses',
    columns: [['registration_no', 'Registration'], ['bus_type', 'Type'], ['capacity', 'Seats']],
    add: [['registration_no', 'Registration', 'text'], ['bus_type', 'Type', 'text'], ['capacity', 'Seats', 'number']],
    statuses: ['ACTIVE', 'BREAKDOWN', 'MAINTENANCE'],
  },
  drivers: {
    id: 'driver_id', title: 'Drivers',
    columns: [['name', 'Name'], ['employee_no', 'Employee no']],
    add: [['name', 'Name', 'text'], ['employee_no', 'Employee no', 'text']],
    statuses: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'],
  },
  platforms: {
    id: 'platform_id', title: 'Platforms',
    columns: [['platform_code', 'Code']],
    add: [['platform_code', 'Code', 'text']],
    statuses: ['ACTIVE', 'CLOSED'],
  },
  stops: {
    id: 'stop_id', title: 'Stops',
    columns: [['name', 'Name'], ['city', 'City']],
    add: [['name', 'Name', 'text'], ['city', 'City', 'text']],
    statuses: null,
  },
  conductors: {
    id: 'conductor_id', title: 'Conductors',
    columns: [['name', 'Name'], ['email', 'Login email']],
    add: [['name', 'Name', 'text'], ['email', 'Login email', 'email'], ['password', 'First password (8+)', 'password']],
    statuses: ['ACTIVE', 'INACTIVE'],
  },
};

// SimpleTable: list + status changer + add form for one table.
function SimpleTable({ table }) {
  const cfg = TABLES[table];
  const notify = useToast();
  const [rows, setRows] = useState([]);
  const [draft, setDraft] = useState({});
  const [error, setError] = useState(null);

  const load = useCallback(() => get(`/api/operator/${table}`).then(setRows).catch(setError), [table]);
  useEffect(() => { load(); setDraft({}); setError(null); }, [load]);

  // add: POST the new row (numbers converted), then reload.
  async function add(e) {
    e.preventDefault();
    setError(null);
    const body = Object.fromEntries(cfg.add.map(([k, , type]) => [k, type === 'number' ? Number(draft[k]) : draft[k]]).filter(([, v]) => v !== undefined && v !== ''));
    try {
      await post(`/api/operator/${table}`, body);
      notify(`${cfg.title}: added`, 'ok');
      setDraft({});
      load();
    } catch (err) {
      setError(err);
    }
  }

  // setStatus: retire / reactivate a row.
  async function setStatus(row, status) {
    try {
      await patch(`/api/operator/${table}/${row[cfg.id]}`, { status });
      load();
    } catch (err) {
      notify(errorText(err), 'error');
    }
  }

  return (
    <div className="grid two">
      <div className="card table-wrap">
        <table>
          <thead><tr><th>#</th>{cfg.columns.map(([k, label]) => <th key={k}>{label}</th>)}{cfg.statuses && <th>Status</th>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[cfg.id]}>
                <td>{r[cfg.id]}</td>
                {cfg.columns.map(([k]) => <td key={k}>{r[k]}</td>)}
                {cfg.statuses && (
                  <td>
                    <select value={r.status} onChange={(e) => setStatus(r, e.target.value)} aria-label="Status">
                      {cfg.statuses.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
                    </select>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="card stack" onSubmit={add}>
        <h2>Add to {cfg.title.toLowerCase()}</h2>
        {cfg.add.map(([k, label, type]) => (
          <Field key={k} label={label}>
            <input type={type} value={draft[k] ?? ''} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} required={k !== 'bus_type'} min={type === 'number' ? 1 : undefined} />
          </Field>
        ))}
        <Message kind="error">{errorText(error)}</Message>
        <button className="btn primary">Add</button>
      </form>
    </div>
  );
}

// Routes: list of routes with their stops, and a builder for a new route.
// The first stop must be the source (offset 0), the last the destination,
// and the minutes after departure must grow along the route.
function Routes() {
  const notify = useToast();
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [name, setName] = useState('');
  const [fare, setFare] = useState('');
  const [path, setPath] = useState([{ stop_id: '', sched_offset_min: 0 }, { stop_id: '', sched_offset_min: '' }]);
  const [error, setError] = useState(null);

  const load = useCallback(() => Promise.all([get('/api/operator/routes'), get('/api/stops')]).then(([r, s]) => { setRoutes(r); setStops(s); }).catch(setError), []);
  useEffect(() => { load(); }, [load]);

  const setStop = (i, k, v) => setPath(path.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  // add: POST the route with its ordered stops.
  async function add(e) {
    e.preventDefault();
    setError(null);
    const list = path.map((p) => ({ stop_id: Number(p.stop_id), sched_offset_min: Number(p.sched_offset_min) }));
    try {
      await post('/api/operator/routes', {
        name, base_fare: Number(fare), source_stop_id: list[0].stop_id, destination_stop_id: list.at(-1).stop_id, stops: list,
      });
      notify('Route added', 'ok');
      setName('');
      setFare('');
      setPath([{ stop_id: '', sched_offset_min: 0 }, { stop_id: '', sched_offset_min: '' }]);
      load();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="grid two">
      <div className="card stack">
        {routes.map((r) => (
          <div key={r.route_id}>
            <b>{r.name}</b> <span className="muted small">· fare ₹{Number(r.base_fare).toFixed(0)}{r.distance_km ? ` · ${r.distance_km} km` : ''}</span>
            <div className="small muted">{r.stops.map((s) => `${s.stop_name} (+${s.sched_offset_min})`).join(' → ')}</div>
          </div>
        ))}
      </div>
      <form className="card stack" onSubmit={add}>
        <h2>New route</h2>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Fare (₹)"><input type="number" min="0" step="0.5" value={fare} onChange={(e) => setFare(e.target.value)} required /></Field>
        <div className="small muted">Stops in order, with minutes after departure:</div>
        {path.map((p, i) => (
          <div key={i} className="row">
            <select value={p.stop_id} onChange={(e) => setStop(i, 'stop_id', e.target.value)} required aria-label={`Stop ${i + 1}`}>
              <option value="">Stop {i + 1}</option>
              {stops.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}
            </select>
            <input type="number" min="0" value={p.sched_offset_min} disabled={i === 0} onChange={(e) => setStop(i, 'sched_offset_min', e.target.value)} required style={{ width: 80 }} aria-label="Minutes" />
            {path.length > 2 && <button type="button" className="btn" onClick={() => setPath(path.filter((_, j) => j !== i))}>Remove</button>}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setPath([...path, { stop_id: '', sched_offset_min: '' }])}>Add stop</button>
        <Message kind="error">{errorText(error)}</Message>
        <button className="btn primary">Add route</button>
      </form>
    </div>
  );
}

// MasterData: the sub-tabs.
export default function MasterData() {
  const [tab, setTab] = useState('buses');
  return (
    <>
      <Tabs tabs={[...Object.entries(TABLES).map(([k, c]) => [k, c.title]), ['routes', 'Routes']]} value={tab} onChange={setTab} />
      {tab === 'routes' ? <Routes /> : <SimpleTable key={tab} table={tab} />}
      <p className="small muted" style={{ marginTop: 12 }}>
        Nothing is deleted: set a bus to maintenance, a driver to inactive or a platform to closed, and it is no longer offered.
      </p>
    </>
  );
}
