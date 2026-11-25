// AlertsPanel.jsx: what needs the operator: disruption events waiting for
// approval (open the drawer), events being solved now, and unread
// conductor feedback (mark read). "Raise event" lets the operator report
// a delay or breakdown directly.

import { fmtTime } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import { EmptyState } from '../../components/Feedback.jsx';
import { Arrow, Check, Plus } from '../../components/icons/index.jsx';
import { humanize } from '../../components/statusChip.js';

// AlertsPanel: data = dashboard; onOpen(event), onAck(feedback), onRaise().
export default function AlertsPanel({ data, onOpen, onAck, onRaise, className = '' }) {
  const working = data.disruptions.filter((e) => e.status === 'IN_PROGRESS');
  const nothing = data.pending_approvals.length + data.pending_feedback.length + working.length === 0;
  return (
    <Card className={className} title="Alerts" subtitle="Approve rescheduling, or mark conductor feedback as read."
      actions={<Button icon={Plus} onClick={onRaise}>Raise event</Button>}>
      {nothing && <EmptyState>All quiet. No alerts need you right now.</EmptyState>}
      <ul className="alerts">
        {data.pending_approvals.map((e) => (
          <li key={`e${e.event_id}`} className={`alert alert-${e.type === 'BREAKDOWN' ? 'danger' : 'warn'}`}>
            <Chip status={e.type === 'BREAKDOWN' ? 'BREAKDOWN' : 'DELAYED'} delay={e.delay_min ?? 0} />
            <div className="alert-body">
              <div className="strong">Trip {e.trip_id} · {e.route_name}</div>
              <div className="muted small num">
                {e.type === 'BREAKDOWN' ? 'Needs a replacement bus' : 'Later trips may need to move'} · reported by {e.source.toLowerCase()} at {fmtTime(e.created_at)}
              </div>
            </div>
            <Button variant="primary" icon={Arrow} onClick={() => onOpen(e)}>Review</Button>
          </li>
        ))}
        {working.map((e) => (
          <li key={`w${e.event_id}`} className="alert">
            <Chip status="IN_PROGRESS" />
            <div className="alert-body"><div className="strong">Trip {e.trip_id} · {e.route_name}</div><div className="muted small">Approved. The scheduler is working on it.</div></div>
          </li>
        ))}
        {data.pending_feedback.map((f) => (
          <li key={`f${f.feedback_id}`} className="alert">
            <Chip status={f.type} tone={f.type === 'BREAKDOWN' ? 'danger' : f.type === 'ON_TIME' ? 'ok' : 'neutral'}>{humanize(f.type)}</Chip>
            <div className="alert-body">
              <div className="strong">Trip {f.trip_id} · {f.conductor_name}</div>
              <div className="muted small num">{f.remark ? `“${f.remark}” · ` : ''}{fmtTime(f.created_at)}</div>
            </div>
            <Button icon={Check} onClick={() => onAck(f)}>Mark read</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
