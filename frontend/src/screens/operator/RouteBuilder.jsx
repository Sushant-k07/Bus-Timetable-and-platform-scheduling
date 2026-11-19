// RouteBuilder.jsx: modal to create a route: name, fare and the ordered
// stops with minutes after departure. The first stop is the source
// (0 min), the last the destination; minutes must grow along the route.

import { useState } from 'react';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import { Field, Notice } from '../../components/Feedback.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Close, Plus } from '../../components/icons/index.jsx';

const START = () => [{ stop_id: '', min: '0' }, { stop_id: '', min: '' }];

// RouteBuilder: onCreate(body) may throw; the error is shown in the form.
export default function RouteBuilder({ open, stops, onClose, onCreate }) {
  const [name, setName] = useState('');
  const [fare, setFare] = useState('');
  const [path, setPath] = useState(START);
  const [error, setError] = useState(null);
  const setStop = (i, k, v) => setPath(path.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  // submit: POST the route with its stops, then reset.
  async function submit(e) {
    e.preventDefault();
    setError(null);
    const list = path.map((p) => ({ stop_id: Number(p.stop_id), sched_offset_min: Number(p.min) }));
    try {
      await onCreate({ name, base_fare: Number(fare), source_stop_id: list[0].stop_id, destination_stop_id: list.at(-1).stop_id, stops: list });
      setName(''); setFare(''); setPath(START());
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New route" wide
      footer={<><Button size="lg" onClick={onClose}>Cancel</Button><Button size="lg" variant="primary" type="submit" form="route-builder">Add route</Button></>}>
      <form id="route-builder" className="stack" onSubmit={submit}>
        <div className="form-2">
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required placeholder="R4 Hubballi - Gokul" /></Field>
          <Field label="Fare (₹)"><input type="number" min="0" step="0.5" value={fare} onChange={(e) => setFare(e.target.value)} required /></Field>
        </div>
        <fieldset className="builder">
          <legend className="field-label">Stops in order</legend>
          {path.map((p, i) => (
            <div key={i} className="builder-row">
              <span className="builder-n num" aria-hidden="true">{i + 1}</span>
              <select value={p.stop_id} onChange={(e) => setStop(i, 'stop_id', e.target.value)} required aria-label={`Stop ${i + 1}`}>
                <option value="">Choose stop {i + 1}</option>
                {stops.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}
              </select>
              <input type="number" min="0" value={p.min} disabled={i === 0} onChange={(e) => setStop(i, 'min', e.target.value)} required aria-label={`Minutes after departure at stop ${i + 1}`} />
              <Button variant="ghost" icon={Close} label={`Remove stop ${i + 1}`} disabled={path.length <= 2} onClick={() => setPath(path.filter((_, j) => j !== i))} />
            </div>
          ))}
          <div><Button icon={Plus} onClick={() => setPath([...path, { stop_id: '', min: '' }])}>Add stop</Button></div>
        </fieldset>
        <Notice kind="error">{errorText(error)}</Notice>
      </form>
    </Modal>
  );
}
