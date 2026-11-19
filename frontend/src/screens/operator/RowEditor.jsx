// RowEditor.jsx: add / edit form for one master-data row, in a modal.
// On edit only changed fields are sent; conductors can only change status.

import { useState } from 'react';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import { Field, Notice } from '../../components/Feedback.jsx';
import { Modal } from '../../components/Modal.jsx';
import { humanize } from '../../components/statusChip.js';

// RowEditor: row = the row, 'new', or null (closed); onSave(values) may throw.
export default function RowEditor({ cfg, row, onClose, onSave }) {
  const isNew = row === 'new';
  const fields = cfg.fields.filter(([, , , o]) => isNew || !(o?.newOnly || cfg.statusOnly));
  const initial = Object.fromEntries([...fields.map(([k]) => [k, isNew ? '' : String(row?.[k] ?? '')]), ['status', isNew ? 'ACTIVE' : row?.status ?? '']]);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // submit: build the body (numbers converted, unchanged fields left out).
  async function submit(e) {
    e.preventDefault();
    setError(null);
    const keys = [...fields.map(([k]) => k), ...(cfg.statuses && !isNew ? ['status'] : [])];
    const body = {};
    for (const k of keys) {
      if (!isNew && form[k] === initial[k]) continue;
      const type = fields.find(([f]) => f === k)?.[2];
      if (form[k] === '' && isNew) continue;
      body[k] = type === 'number' ? Number(form[k]) : form[k] === '' ? null : form[k];
    }
    if (!Object.keys(body).length) return setError({ message: 'Nothing has changed yet.' });
    setBusy(true);
    try {
      await onSave(body);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={Boolean(row)} onClose={onClose} title={isNew ? `Add ${cfg.noun}` : `Edit ${cfg.noun} ${row?.[cfg.id]}`}
      footer={<><Button size="lg" onClick={onClose}>Cancel</Button><Button size="lg" variant="primary" type="submit" form="row-editor" disabled={busy}>{isNew ? 'Add' : 'Save'}</Button></>}>
      <form id="row-editor" className="stack" onSubmit={submit}>
        {fields.map(([k, label, type, o]) => (
          <Field key={k} label={label} hint={o?.optional ? 'Optional' : undefined}>
            <input type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} required={!o?.optional} min={type === 'number' ? 1 : undefined} minLength={type === 'password' ? 8 : undefined} />
          </Field>
        ))}
        {cfg.statuses && !isNew && (
          <Field label="Status" hint="Retired resources are no longer offered for new trips.">
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {cfg.statuses.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
          </Field>
        )}
        <Notice kind="error">{errorText(error)}</Notice>
      </form>
    </Modal>
  );
}
