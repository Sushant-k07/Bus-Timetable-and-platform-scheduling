// Dashboard.jsx: live control room (GET /api/operator/dashboard,
// WS /ws/operator/dashboard): KPI strip, alerts to act on, departure board
// of the day's trips and the platform timeline. An alert opens a drawer
// where the operator approves or rejects rescheduling.

import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post } from '../../api/client.js';
import { useLive } from '../../lib/live.js';
import { errorText } from '../../lib/errors.js';
import { fmtTime } from '../../lib/format.js';
import Card from '../../components/Card.jsx';
import PlatformTimeline from '../../components/PlatformTimeline.jsx';
import { Field, Notice, Skeleton } from '../../components/Feedback.jsx';
import { useConfirm } from '../../components/Modal.jsx';
import { useToast } from '../../components/Toast.jsx';
import KpiStrip from './KpiStrip.jsx';
import AlertsPanel from './AlertsPanel.jsx';
import TripsBoard from './TripsBoard.jsx';
import AlertDrawer from './AlertDrawer.jsx';
import RaiseEventModal from './RaiseEventModal.jsx';
import { SeatsTile, StatusMixTile } from './InsightTiles.jsx';

// liveToast: a short notice for events worth interrupting for.
function liveToast(m) {
  const p = m.payload ?? {};
  if (m.event === 'feedback.alert') return [`Trip ${p.trip_id}: ${p.type.replace('_', ' ').toLowerCase()} reported by ${p.conductor_name}`, p.type === 'BREAKDOWN' ? 'error' : 'info'];
  if (m.event === 'disruption.updated' && p.status === 'RESOLVED') return [`Event ${p.event_id} resolved: trips ${p.affected_trips.join(', ')} updated`, 'ok'];
  if (m.event === 'disruption.updated' && p.status === 'NO_FEASIBLE') return [`Event ${p.event_id}: no automatic solution. Please decide manually.`, 'error'];
  return null;
}

// Dashboard: date = day shown; setDate changes it.
export default function Dashboard({ date, setDate }) {
  const notify = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);       // { event, before?, outcome? } in the drawer
  const [raising, setRaising] = useState(false);
  const openRef = useRef(null);
  openRef.current = open;

  const load = useCallback(() => get(`/api/operator/dashboard?date=${date}`).then((d) => { setData(d); setError(null); }).catch(setError), [date]);
  useEffect(() => { setData(null); load(); }, [load]);
  useLive('/ws/operator/dashboard', {
    poll: load,
    onMessage: (m) => {
      const t = liveToast(m);
      if (t) notify(...t);
      // the drawer waits for the outcome of the event it approved
      if (m.event === 'disruption.updated' && ['RESOLVED', 'NO_FEASIBLE'].includes(m.payload.status) && openRef.current?.event.event_id === m.payload.event_id) {
        setOpen((o) => ({ ...o, outcome: m.payload }));
      }
      load();
    },
  });

  // act: one operator action with error toast and reload.
  const act = useCallback(async (fn, okText) => {
    try {
      const r = await fn();
      if (okText) notify(okText, 'ok');
      return r;
    } catch (err) {
      notify(errorText(err), 'error');
      return null;
    } finally {
      load();
    }
  }, [load, notify]);

  // approve: remember the trips as they were, so the drawer can show what changed.
  async function approve(event) {
    setOpen({ event, before: data.trips, outcome: null });
    const r = await act(() => post(`/api/disruptions/${event.event_id}/approve`));
    if (!r) setOpen({ event });
  }

  // cancelTrip: confirm, then cancel (its bookings are cancelled too).
  async function cancelTrip(t) {
    const ok = await confirm({ title: `Cancel trip ${t.trip_id}?`, body: `${t.route_name} at ${fmtTime(t.sched_dep)}. Its ${t.booked_seats} bookings are cancelled too.`, confirmLabel: 'Cancel trip', cancelLabel: 'Keep trip', danger: true });
    if (ok) await act(() => post(`/api/trips/${t.trip_id}/cancel`), `Trip ${t.trip_id} cancelled`);
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div><h1>Control room</h1><p>Live view of today’s services. Alerts appear here the moment a conductor reports them.</p></div>
        <Field label="Day"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Notice kind="error">{errorText(error)}</Notice>
      {!data ? <Card><Skeleton rows={6} height={22} /></Card> : (
        <div className="bento">
          <KpiStrip data={data} />
          <AlertsPanel className="b-span-2" data={data} onOpen={(event) => setOpen({ event })} onRaise={() => setRaising(true)}
            onAck={(f) => act(() => post(`/api/feedback/${f.feedback_id}/ack`))} />
          <StatusMixTile className="b-span-1" data={data} />
          <SeatsTile className="b-span-1" data={data} />
          <TripsBoard className="b-span-4" trips={data.trips} onCancel={cancelTrip} />
          <Card className="b-span-4" title="Platform timeline" subtitle="Each bar is the 15 minutes a trip holds its platform before departure. Overlaps are outlined in red.">
            <PlatformTimeline trips={data.trips} />
          </Card>
        </div>
      )}
      <AlertDrawer open={open} data={data} onClose={() => setOpen(null)} onApprove={approve}
        onReject={(e) => act(() => post(`/api/disruptions/${e.event_id}/dismiss`), 'Alert rejected').then(() => setOpen(null))}
        onCancelTrip={cancelTrip} />
      {data && <RaiseEventModal open={raising} trips={data.active_trips} onClose={() => setRaising(false)}
        onSubmit={(body) => act(() => post('/api/disruptions', body), 'Event created. Open it to approve.').then(() => setRaising(false))} />}
    </div>
  );
}
