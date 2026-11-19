// TripEditor.jsx: drawer to add a trip (POST /api/operator/trips) or change
// one (PATCH /api/operator/trips/{id}, only the fields that changed).
// Retired resources are hidden unless the trip already uses them.

import { useState } from 'react';
import { patch, post } from '../../api/client.js';
import { fromLocalDateTime, localDateTime } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import { Field, Notice } from '../../components/Feedback.jsx';
import { Drawer } from '../../components/Modal.jsx';
import { useToast } from '../../components/Toast.jsx';

const EDITABLE = ['bus_id', 'driver_id', 'conductor_id', 'platform_id', 'sched_dep', 'sched_arr'];

// formFrom: editor values for a trip (strings, as inputs want them).
function formFrom(t, date) {
  if (!t) return { route_id: '', bus_id: '', driver_id: '', conductor_id: '', platform_id: '', sched_dep: `${date}T08:00`, sched_arr: `${date}T09:00` };
  return {
    route_id: String(t.route_id), bus_id: String(t.bus_id), driver_id: String(t.driver_id),
    conductor_id: t.conductor_id ? String(t.conductor_id) : '', platform_id: t.platform_id ? String(t.platform_id) : '',
    sched_dep: localDateTime(t.sched_dep), sched_arr: localDateTime(t.sched_arr),
  };
}

// TripEditor: trip = the trip, 'new', or null (closed).
export default function TripEditor({ trip, date, lists, onClose, onSaved }) {
  const notify = useToast();
  const isNew = trip === 'new';
  const initial = formFrom(isNew ? null : trip, date);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // save: create, or send only what changed.
  async function save(e) {
    e.preventDefault();
    setError(null);
    const num = (v) => (v ? Number(v) : null);
    const values = {
      route_id: num(form.route_id), bus_id: num(form.bus_id), driver_id: num(form.driver_id), conductor_id: num(form.conductor_id),
      platform_id: num(form.platform_id), sched_dep: fromLocalDateTime(form.sched_dep), sched_arr: fromLocalDateTime(form.sched_arr),
    };
    try {
      if (isNew) {
        const r = await post('/api/operator/trips', values);
        notify(`Trip ${r.trip_id} added`, 'ok');
      } else {
        const change = Object.fromEntries(EDITABLE.filter((k) => form[k] !== initial[k]).map((k) => [k, values[k]]));
        if (!Object.keys(change).length) return setError({ message: 'Nothing has changed yet.' });
        await patch(`/api/operator/trips/${trip.trip_id}`, change);
        notify(`Trip ${trip.trip_id} updated`, 'ok');
      }
      onSaved();
    } catch (err) {
      setError(err);
    }
  }

  // pick: a select of usable items; `optional` adds a "none" choice.
  const pick = (k, items, id, label, optional) => (
    <select value={form[k]} onChange={set(k)} required={!optional}>
      <option value="">{optional ? 'None' : 'Choose'}</option>
      {items.filter((x) => !x.status || x.status === 'ACTIVE' || String(x[id]) === form[k]).map((x) => <option key={x[id]} value={x[id]}>{label(x)}</option>)}
    </select>
  );

  return (
    <Drawer open={Boolean(trip)} onClose={onClose} title={isNew ? 'New trip' : `Trip ${trip?.trip_id}`}
      footer={<><Button size="lg" onClick={onClose}>Cancel</Button><Button size="lg" variant="primary" type="submit" form="trip-editor">{isNew ? 'Add trip' : 'Save changes'}</Button></>}>
      <form id="trip-editor" className="stack" onSubmit={save}>
        <Field label="Route">
          {isNew ? pick('route_id', lists.routes, 'route_id', (r) => r.name) : <input value={lists.routes.find((r) => String(r.route_id) === form.route_id)?.name ?? ''} disabled />}
        </Field>
        <div className="form-2">
          <Field label="Departs (IST)"><input type="datetime-local" value={form.sched_dep} onChange={set('sched_dep')} required /></Field>
          <Field label="Arrives (IST)"><input type="datetime-local" value={form.sched_arr} onChange={set('sched_arr')} required /></Field>
        </div>
        <Field label="Bus">{pick('bus_id', lists.buses, 'bus_id', (b) => `${b.registration_no} · ${b.capacity} seats`)}</Field>
        <Field label="Driver">{pick('driver_id', lists.drivers, 'driver_id', (d) => d.name)}</Field>
        <Field label="Conductor" hint="The conductor sees this trip on their phone.">{pick('conductor_id', lists.conductors, 'conductor_id', (c) => c.name, true)}</Field>
        <Field label="Platform" hint="Held for 15 minutes before departure.">{pick('platform_id', lists.platforms, 'platform_id', (p) => p.platform_code, true)}</Field>
        <Notice kind="error">{errorText(error)}</Notice>
      </form>
    </Drawer>
  );
}
