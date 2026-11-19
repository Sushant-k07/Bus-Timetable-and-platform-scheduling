// RoutesPanel.jsx: routes with their stop lines, a builder for a new route
// (ordered stops with minutes after departure) and edit of name / fare.

import { useCallback, useEffect, useState } from 'react';
import { get, patch, post } from '../../api/client.js';
import { errorText } from '../../lib/errors.js';
import { money } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import { Field, Notice, Skeleton } from '../../components/Feedback.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Edit, Plus } from '../../components/icons/index.jsx';
import RouteBuilder from './RouteBuilder.jsx';

// RoutesPanel: list + modals.
export default function RoutesPanel() {
  const notify = useToast();
  const [routes, setRoutes] = useState(null);
  const [stops, setStops] = useState([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', base_fare: '' });
  const [error, setError] = useState(null);

  const load = useCallback(() => Promise.all([get('/api/operator/routes'), get('/api/stops')]).then(([r, s]) => { setRoutes(r); setStops(s); }).catch(setError), []);
  useEffect(() => { load(); }, [load]);

  // saveEdit: name and fare of an existing route.
  async function saveEdit(e) {
    e.preventDefault();
    try {
      await patch(`/api/operator/routes/${editing.route_id}`, { name: form.name, base_fare: Number(form.base_fare) });
      notify('Route saved', 'ok');
      setEditing(null);
      load();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <Card title="Routes" subtitle="Stops in order, with minutes after departure."
        actions={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add route</Button>}>
        {!routes ? <Skeleton rows={3} /> : (
          <ul className="routes">
            {routes.map((r) => (
              <li key={r.route_id} className="route-item">
                <div className="grow">
                  <div className="row"><span className="strong">{r.name}</span><span className="muted small num">{money(r.base_fare)}{r.distance_km ? ` · ${r.distance_km} km` : ''}</span></div>
                  <ol className="route-stops num">
                    {r.stops.map((s) => <li key={s.stop_id}><span className="route-dot" aria-hidden="true" />{s.stop_name} <span className="muted">+{s.sched_offset_min}</span></li>)}
                  </ol>
                </div>
                <Button variant="ghost" icon={Edit} label={`Edit ${r.name}`} onClick={() => { setEditing(r); setForm({ name: r.name, base_fare: String(r.base_fare) }); setError(null); }} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <RouteBuilder open={adding} stops={stops} onClose={() => setAdding(false)}
        onCreate={async (body) => { await post('/api/operator/routes', body); notify('Route added', 'ok'); setAdding(false); load(); }} />
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? ''}`}
        footer={<><Button size="lg" onClick={() => setEditing(null)}>Cancel</Button><Button size="lg" variant="primary" type="submit" form="route-edit">Save</Button></>}>
        <form id="route-edit" className="stack" onSubmit={saveEdit}>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Fare (₹)"><input type="number" min="0" step="0.5" value={form.base_fare} onChange={(e) => setForm({ ...form, base_fare: e.target.value })} required /></Field>
          <Notice kind="error">{errorText(error)}</Notice>
        </form>
      </Modal>
    </>
  );
}
