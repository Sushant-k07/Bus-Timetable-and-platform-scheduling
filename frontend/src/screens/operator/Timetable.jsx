// Timetable.jsx: the operator's timetable for a day. Pick a trip to change
// its bus, driver, conductor (assignment, handbook 4.20), platform or
// times (PATCH /api/operator/trips/{id}); or add a new trip
// (POST /api/operator/trips). The server refuses anything that clashes.

import { useCallback, useEffect, useState } from 'react';
import { get, patch, post } from '../../lib/api.js';
import { fmtTime, fromLocalDateTime, localDateTime } from '../../lib/format.js';
import { Badge, Field, Message, errorText, useToast } from '../../components/ui.jsx';

const EMPTY = { route_id: '', bus_id: '', driver_id: '', conductor_id: '', platform_id: '', sched_dep: '', sched_arr: '' };

// formFrom: editor values for an existing trip.
function formFrom(t) {
  return {
    route_id: String(t.route_id), bus_id: String(t.bus_id), driver_id: String(t.driver_id),
    conductor_id: t.conductor_id ? String(t.conductor_id) : '', platform_id: t.platform_id ? String(t.platform_id) : '',
    sched_dep: localDateTime(t.sched_dep), sched_arr: localDateTime(t.sched_arr),
  };
}

// Timetable: trip list plus an editor for the selected (or a new) trip.
export default function Timetable({ date, setDate }) {
  const notify = useToast();
  const [trips, setTrips] = useState([]);
  const [lists, setLists] = useState(null);
  const [selected, setSelected] = useState(null); // trip_id, 'new' or null
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);

  const load = useCallback(() => get(`/api/operator/trips?date=${date}`).then(setTrips).catch(setError), [date]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all(['routes', 'buses', 'drivers', 'platforms', 'conductors'].map((t) => get(`/api/operator/${t}`)))
      .then(([routes, buses, drivers, platforms, conductors]) => setLists({ routes, buses, drivers, platforms, conductors }))
      .catch(setError);
  }, []);

  // pick: open the editor for a trip (or a new one).
  function pick(t) {
    setError(null);
    if (t === 'new') {
      setSelected('new');
      setForm({ ...EMPTY, sched_dep: `${date}T08:00`, sched_arr: `${date}T09:00` });
    } else {
      setSelected(t.trip_id);
      setForm(formFrom(t));
    }
  }

  // save: create or update; only changed fields are sent on update.
  async function save(e) {
    e.preventDefault();
    setError(null);
    const values = {
      route_id: Number(form.route_id), bus_id: Number(form.bus_id), driver_id: Number(form.driver_id),
      conductor_id: form.conductor_id ? Number(form.conductor_id) : null,
      platform_id: form.platform_id ? Number(form.platform_id) : null,
      sched_dep: fromLocalDateTime(form.sched_dep), sched_arr: fromLocalDateTime(form.sched_arr),
    };
    try {
      if (selected === 'new') {
        const r = await post('/api/operator/trips', values);
        notify(`Trip ${r.trip_id} added`, 'ok');
      } else {
        const before = formFrom(trips.find((t) => t.trip_id === selected));
        const change = {};
        for (const k of ['bus_id', 'driver_id', 'conductor_id', 'platform_id', 'sched_dep', 'sched_arr']) {
          if (form[k] !== before[k]) change[k] = values[k];
        }
        if (Object.keys(change).length === 0) return setError({ message: 'Nothing changed.' });
        await patch(`/api/operator/trips/${selected}`, change);
        notify(`Trip ${selected} updated`, 'ok');
      }
      setSelected(null);
      load();
    } catch (err) {
      setError(err);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const select = (k, items, idKey, labelOf, optional) => (
    <select value={form[k]} onChange={set(k)} required={!optional}>
      <option value="">{optional ? 'none' : 'Choose'}</option>
      {items.map((x) => <option key={x[idKey]} value={x[idKey]}>{labelOf(x)}</option>)}
    </select>
  );

  return (
    <div className="grid two">
      <div className="card table-wrap stack">
        <div className="row spread">
          <h2>Timetable</h2>
          <div className="row">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Day" />
            <button className="btn primary" onClick={() => pick('new')} disabled={!lists}>Add trip</button>
          </div>
        </div>
        {trips.length === 0 && <p className="muted small">No trips on this day. (Sample trips run on 20 Nov 2026.)</p>}
        {trips.length > 0 && (
          <table>
            <thead><tr><th>Dep</th><th>Trip</th><th>Route</th><th>Bus</th><th>Conductor</th><th>Pf</th><th>Status</th></tr></thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.trip_id} className={`clickable ${selected === t.trip_id ? 'selected' : ''}`} onClick={() => pick(t)}>
                  <td>{fmtTime(t.sched_dep)}–{fmtTime(t.sched_arr)}</td>
                  <td>{t.trip_id}</td>
                  <td>{t.route_name}</td>
                  <td>{t.registration_no}</td>
                  <td>{t.conductor_name ?? <span className="muted">none</span>}</td>
                  <td>{t.platform_code ?? '-'}</td>
                  <td><Badge status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        {!selected && <p className="muted">Click a trip to edit it, or add a new trip.</p>}
        {selected && lists && (
          <form className="stack" onSubmit={save}>
            <h2>{selected === 'new' ? 'New trip' : `Trip ${selected}`}</h2>
            <Field label="Route">
              {selected === 'new'
                ? select('route_id', lists.routes, 'route_id', (r) => r.name)
                : <input value={lists.routes.find((r) => String(r.route_id) === form.route_id)?.name ?? ''} disabled />}
            </Field>
            <Field label="Bus">{select('bus_id', lists.buses.filter((b) => b.status === 'ACTIVE' || String(b.bus_id) === form.bus_id), 'bus_id', (b) => `${b.registration_no} (${b.capacity} seats)`)}</Field>
            <Field label="Driver">{select('driver_id', lists.drivers.filter((d) => d.status === 'ACTIVE' || String(d.driver_id) === form.driver_id), 'driver_id', (d) => d.name)}</Field>
            <Field label="Conductor">{select('conductor_id', lists.conductors.filter((c) => c.status === 'ACTIVE' || String(c.conductor_id) === form.conductor_id), 'conductor_id', (c) => c.name, true)}</Field>
            <Field label="Platform">{select('platform_id', lists.platforms.filter((p) => p.status === 'ACTIVE' || String(p.platform_id) === form.platform_id), 'platform_id', (p) => p.platform_code, true)}</Field>
            <div className="row">
              <Field label="Departs (India time)"><input type="datetime-local" value={form.sched_dep} onChange={set('sched_dep')} required /></Field>
              <Field label="Arrives"><input type="datetime-local" value={form.sched_arr} onChange={set('sched_arr')} required /></Field>
            </div>
            <Message kind="error">{errorText(error)}</Message>
            <div className="row">
              <button className="btn primary">{selected === 'new' ? 'Add trip' : 'Save changes'}</button>
              <button type="button" className="btn" onClick={() => setSelected(null)}>Close</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
