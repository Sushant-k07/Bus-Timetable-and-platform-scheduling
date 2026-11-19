// RaiseEventModal.jsx: the operator reports a delay (with minutes) or a
// breakdown for an active trip (POST /api/disruptions). The new event then
// waits in the alerts list for approval.

import { useState } from 'react';
import { fmtTime } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import { Field } from '../../components/Feedback.jsx';
import { Modal } from '../../components/Modal.jsx';

const EMPTY = { trip_id: '', type: 'DELAY', delay_min: '' };

// RaiseEventModal: trips = active trips; onSubmit(body).
export default function RaiseEventModal({ open, trips, onClose, onSubmit }) {
  const [form, setForm] = useState(EMPTY);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // submit: send and reset the form.
  function submit(e) {
    e.preventDefault();
    onSubmit({
      trip_id: Number(form.trip_id), type: form.type,
      delay_min: form.type === 'DELAY' && form.delay_min !== '' ? Number(form.delay_min) : undefined,
    });
    setForm(EMPTY);
  }

  return (
    <Modal open={open} onClose={onClose} title="Raise an event"
      footer={<><Button size="lg" onClick={onClose}>Cancel</Button><Button size="lg" variant="primary" type="submit" form="raise-event">Create event</Button></>}>
      <form id="raise-event" className="stack" onSubmit={submit}>
        <Field label="Trip">
          <select value={form.trip_id} onChange={set('trip_id')} required>
            <option value="">Choose a trip</option>
            {trips.map((t) => <option key={t.trip_id} value={t.trip_id}>{fmtTime(t.sched_dep)} · trip {t.trip_id} · {t.route_name}</option>)}
          </select>
        </Field>
        <Field label="What happened">
          <select value={form.type} onChange={set('type')}>
            <option value="DELAY">Delay</option>
            <option value="BREAKDOWN">Breakdown</option>
          </select>
        </Field>
        {form.type === 'DELAY' && (
          <Field label="Minutes late" hint="Later trips on the same bus are pushed back by what is needed.">
            <input type="number" min="0" max="1440" value={form.delay_min} onChange={set('delay_min')} />
          </Field>
        )}
      </form>
    </Modal>
  );
}
