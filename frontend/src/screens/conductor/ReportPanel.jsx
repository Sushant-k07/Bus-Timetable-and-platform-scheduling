// ReportPanel.jsx: live feedback to the control room (FR-12). Quick-pick
// chips plus an optional note. Late and Breakdown open a disruption event,
// so they ask for confirmation first; the others are sent straight away.

import { useState } from 'react';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import { Field } from '../../components/Feedback.jsx';
import { useConfirm } from '../../components/Modal.jsx';
import { CheckCircle, Clock, Road, Users, Wrench } from '../../components/icons/index.jsx';

// The five feedback types the API accepts, in the order a conductor needs them.
const CHOICES = [
  { type: 'OVERCROWDED', label: 'Crowded', icon: Users },
  { type: 'DELAY', label: 'Late', icon: Clock, confirm: 'Report that this bus is running late? The control room may push later trips back.' },
  { type: 'BREAKDOWN', label: 'Breakdown', icon: Wrench, danger: true, confirm: 'Report a breakdown? The control room will look for a replacement bus.' },
  { type: 'ROAD_BLOCK', label: 'Road blocked', icon: Road },
  { type: 'ON_TIME', label: 'All good', icon: CheckCircle },
];

// ReportPanel: onReport(type, label, remark) queues the feedback.
export default function ReportPanel({ active, onReport }) {
  const confirm = useConfirm();
  const [choice, setChoice] = useState(null);
  const [remark, setRemark] = useState('');

  // send: confirm if needed, queue, reset.
  async function send() {
    if (choice.confirm) {
      const ok = await confirm({ title: `Report: ${choice.label.toLowerCase()}`, body: choice.confirm, confirmLabel: `Report ${choice.label.toLowerCase()}`, danger: choice.danger });
      if (!ok) return;
    }
    onReport(choice.type, `Report: ${choice.label.toLowerCase()}`, remark.trim());
    setChoice(null);
    setRemark('');
  }

  return (
    <Card title="Tell the control room" subtitle="Pick what is happening, add a note if useful.">
      <div className="stack">
        <div className="c-chips" role="group" aria-label="What is happening">
          {CHOICES.map((c) => (
            <button key={c.type} type="button" className={`c-chip ${c.danger ? 'c-chip-danger' : ''} ${choice?.type === c.type ? 'is-on' : ''}`}
              aria-pressed={choice?.type === c.type} disabled={!active} onClick={() => setChoice(c)}>
              <c.icon size={20} />{c.label}
            </button>
          ))}
        </div>
        <Field label="Note (optional)"><textarea rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={500} placeholder="For example: tyre puncture near Unkal Lake" /></Field>
        <Button variant={choice?.danger ? 'danger' : 'primary'} size="lg" block className="c-bigbtn" disabled={!choice || !active} onClick={send}>
          {choice ? `Send: ${choice.label}` : 'Pick one above'}
        </Button>
      </div>
    </Card>
  );
}
