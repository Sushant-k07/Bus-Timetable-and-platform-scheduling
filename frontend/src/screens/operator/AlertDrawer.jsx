// AlertDrawer.jsx: one disruption event in detail. Before approval it
// shows the trip and the trips that may move (same bus, later today);
// Approve runs the scheduler (E3 -> E1 -> E2). Afterwards it shows what
// actually changed: new bus and minutes slipped per trip, or why no
// automatic solution exists (then the operator can cancel the trip).

import { fmtTime } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Chip from '../../components/Chip.jsx';
import DelayChain from '../../components/DelayChain.jsx';
import { Drawer, useConfirm } from '../../components/Modal.jsx';
import { Notice } from '../../components/Feedback.jsx';
import { Check, XCircle } from '../../components/icons/index.jsx';
import { outcomeChain, previewChain, reasonText } from './alertOutcome.js';

// AlertDrawer: open = { event, before?, outcome? } or null; data = dashboard.
export default function AlertDrawer({ open, data, onClose, onApprove, onReject, onCancelTrip }) {
  const confirm = useConfirm();
  if (!open || !data) return <Drawer open={false} onClose={onClose} title="" />;
  const { event, before, outcome } = open;
  const trip = data.trips.find((t) => t.trip_id === event.trip_id);
  const feedback = data.pending_feedback.find((f) => f.feedback_id === event.feedback_id);
  const working = Boolean(before) && !outcome;
  const breakdown = event.type === 'BREAKDOWN';

  // reject: dismiss after a confirm step.
  async function reject() {
    const ok = await confirm({ title: 'Reject this alert?', body: 'Nothing will be rescheduled. The event is closed as dismissed.', confirmLabel: 'Reject', cancelLabel: 'Go back', danger: true });
    if (ok) onReject(event);
  }

  const footer = !before ? (
    <>
      <Button size="lg" variant="danger" icon={XCircle} onClick={reject}>Reject</Button>
      <Button size="lg" variant="primary" icon={Check} onClick={() => onApprove(event)}>Approve rescheduling</Button>
    </>
  ) : <Button size="lg" onClick={onClose}>Close</Button>;

  return (
    <Drawer open onClose={onClose} title={`Event ${event.event_id}: ${breakdown ? 'breakdown' : 'delay'}`} footer={footer}>
      <div className="stack">
        <div className="drawer-trip">
          <Chip status={breakdown ? 'BREAKDOWN' : 'DELAYED'} delay={event.delay_min ?? 0} />
          <h3>Trip {event.trip_id} · {event.route_name}</h3>
          {trip && (
            <dl className="drawer-facts num">
              <dt>Departs</dt><dd>{fmtTime(trip.sched_dep)}</dd>
              <dt>Bus</dt><dd>{trip.registration_no}</dd>
              <dt>Driver</dt><dd>{trip.driver_name}</dd>
              <dt>Booked</dt><dd>{trip.booked_seats} of {trip.capacity} seats</dd>
              <dt>Reported</dt><dd>by {event.source.toLowerCase()} at {fmtTime(event.created_at)}</dd>
            </dl>
          )}
          {feedback?.remark && <p className="drawer-quote">“{feedback.remark}” · {feedback.conductor_name}</p>}
        </div>

        {!before && (
          <section className="stack-sm">
            <h3>If you approve</h3>
            <p className="muted small">
              {breakdown
                ? 'The scheduler looks for a free bus with enough seats for this trip and the later trips of the same bus. The driver stays. Unaffected trips are not touched.'
                : `Later trips that depend on this bus are pushed back${event.delay_min ? ` by up to ${event.delay_min} min` : ''}, and moved to another platform if theirs clashes. Nothing else changes.`}
            </p>
            <DelayChain preview items={previewChain(event.trip_id, data.trips)} />
          </section>
        )}
        {working && <Notice kind="info">Approved. The scheduler is finding a solution…</Notice>}
        {outcome?.status === 'RESOLVED' && (
          <section className="stack-sm">
            <Notice kind="ok">Resolved. {outcome.affected_trips.length} trips updated; passengers have been notified.</Notice>
            <h3>What changed</h3>
            <DelayChain items={outcomeChain(before, data.trips, outcome.affected_trips)} />
          </section>
        )}
        {outcome?.status === 'NO_FEASIBLE' && (
          <section className="stack-sm">
            <Notice kind="error">{reasonText(outcome.reason)} The timetable was left unchanged.</Notice>
            {trip && !['CANCELLED', 'COMPLETED'].includes(trip.status) && (
              <div><Button variant="danger" icon={XCircle} onClick={() => onCancelTrip(trip)}>Cancel trip {trip.trip_id}</Button></div>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}
