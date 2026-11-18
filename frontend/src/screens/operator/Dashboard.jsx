// Dashboard.jsx: live control-room view (GET /api/operator/dashboard,
// WS /ws/operator/dashboard): counts per status, alerts to act on (approve /
// dismiss disruptions, acknowledge feedback), raise a disruption, and all
// trips of the day with their last known stop.

import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../../lib/api.js';
import { useLive } from '../../lib/live.js';
import { delayText, fmtTime } from '../../lib/format.js';
import { Badge, Field, LiveIndicator, Message, errorText, useToast } from '../../components/ui.jsx';

// liveText: a toast for operator events worth interrupting for.
function liveText(m) {
  const p = m.payload ?? {};
  if (m.event === 'feedback.alert') return [`Trip ${p.trip_id}: ${p.type.replace('_', ' ').toLowerCase()} reported by ${p.conductor_name}${p.remark ? ` (“${p.remark}”)` : ''}`, p.type === 'BREAKDOWN' ? 'error' : 'info'];
  if (m.event === 'disruption.updated' && p.status === 'RESOLVED') return [`Event ${p.event_id} resolved: trips ${p.affected_trips.join(', ')} updated`, 'ok'];
  if (m.event === 'disruption.updated' && p.status === 'NO_FEASIBLE') return [`Event ${p.event_id}: no automatic solution (${p.reason ?? 'no candidate'}). Please handle manually.`, 'error'];
  return null;
}

// Dashboard: date = day shown; setDate changes it.
export default function Dashboard({ date, setDate }) {
  const notify = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [raise, setRaise] = useState({ trip_id: '', type: 'DELAY', delay_min: '' });

  const load = useCallback(() => get(`/api/operator/dashboard?date=${date}`).then((d) => { setData(d); setError(null); }).catch(setError), [date]);
  useEffect(() => { load(); }, [load]);
  const mode = useLive('/ws/operator/dashboard', {
    poll: load,
    onMessage: (m) => {
      const t = liveText(m);
      if (t) notify(...t);
      load();
    },
  });

  // act: runs one operator action, shows errors, reloads.
  async function act(fn, okText) {
    try {
      await fn();
      if (okText) notify(okText, 'ok');
    } catch (err) {
      notify(errorText(err), 'error');
    }
    load();
  }

  // submitRaise: the operator reports a delay / breakdown directly.
  function submitRaise(e) {
    e.preventDefault();
    act(() => post('/api/disruptions', {
      trip_id: Number(raise.trip_id), type: raise.type,
      delay_min: raise.type === 'DELAY' && raise.delay_min !== '' ? Number(raise.delay_min) : undefined,
    }), 'Disruption event created. Approve it to reschedule.');
    setRaise({ trip_id: '', type: 'DELAY', delay_min: '' });
  }

  if (!data) return <Message kind="error">{errorText(error)}</Message>;
  const inProgress = data.disruptions.filter((e) => e.status === 'IN_PROGRESS');

  return (
    <div className="stack">
      <div className="row spread">
        <div className="row">
          <h1>Control room</h1>
          <LiveIndicator mode={mode} />
        </div>
        <Field label="Day"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Message kind="error">{errorText(error)}</Message>

      <div className="stats">
        {['SCHEDULED', 'RUNNING', 'DELAYED', 'BREAKDOWN', 'COMPLETED', 'CANCELLED'].map((s) => (
          <div key={s} className="card stat"><span className="small muted">{s.toLowerCase()}</span><b>{data.counts[s] ?? 0}</b></div>
        ))}
      </div>

      <div className="grid two">
        <div className="card stack">
          <h2>Waiting for approval ({data.pending_approvals.length})</h2>
          {data.pending_approvals.length === 0 && <p className="muted small">Nothing to approve.</p>}
          {data.pending_approvals.map((e) => (
            <div key={e.event_id} className="row spread">
              <div>
                <Badge status={e.type === 'BREAKDOWN' ? 'BREAKDOWN' : 'DELAYED'} /> <b>Trip {e.trip_id}</b> {e.route_name}
                <div className="small muted">
                  {e.type === 'BREAKDOWN' ? 'Find a replacement bus' : `Delay${e.delay_min ? ` ${e.delay_min} min` : ''}: push later trips back`} · from {e.source.toLowerCase()} · {fmtTime(e.created_at)}
                </div>
              </div>
              <div className="row">
                <button className="btn primary" onClick={() => act(() => post(`/api/disruptions/${e.event_id}/approve`), 'Approved: rescheduling…')}>Approve</button>
                <button className="btn" onClick={() => act(() => post(`/api/disruptions/${e.event_id}/dismiss`), 'Dismissed')}>Dismiss</button>
              </div>
            </div>
          ))}
          {inProgress.length > 0 && <p className="small muted">Being solved now: {inProgress.map((e) => `event ${e.event_id} (trip ${e.trip_id})`).join(', ')}</p>}

          <form className="row" onSubmit={submitRaise} style={{ alignItems: 'end', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <Field label="Trip">
              <select value={raise.trip_id} onChange={(e) => setRaise({ ...raise, trip_id: e.target.value })} required>
                <option value="">Choose</option>
                {data.active_trips.map((t) => <option key={t.trip_id} value={t.trip_id}>{t.trip_id} · {fmtTime(t.sched_dep)} {t.route_name}</option>)}
              </select>
            </Field>
            <Field label="Type">
              <select value={raise.type} onChange={(e) => setRaise({ ...raise, type: e.target.value })}>
                <option value="DELAY">Delay</option>
                <option value="BREAKDOWN">Breakdown</option>
              </select>
            </Field>
            {raise.type === 'DELAY' && (
              <Field label="Minutes"><input type="number" min="0" max="1440" value={raise.delay_min} onChange={(e) => setRaise({ ...raise, delay_min: e.target.value })} style={{ width: 90 }} /></Field>
            )}
            <button className="btn">Raise event</button>
          </form>
        </div>

        <div className="card stack">
          <h2>Conductor feedback ({data.pending_feedback.length})</h2>
          {data.pending_feedback.length === 0 && <p className="muted small">No unread feedback.</p>}
          {data.pending_feedback.map((f) => (
            <div key={f.feedback_id} className="row spread">
              <div>
                <b>{f.type.replace('_', ' ').toLowerCase()}</b> · trip {f.trip_id} · {f.conductor_name}
                <div className="small muted">{f.remark ?? ''} {fmtTime(f.created_at)}</div>
              </div>
              <button className="btn" onClick={() => act(() => post(`/api/feedback/${f.feedback_id}/ack`))}>Mark read</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card table-wrap">
        <h2>Trips ({data.trips.length})</h2>
        {data.trips.length === 0 && <p className="muted small">No trips on this day. (Sample trips run on 20 Nov 2026.)</p>}
        {data.trips.length > 0 && (
          <table>
            <thead><tr><th>Dep</th><th>Arr</th><th>Trip</th><th>Route</th><th>Bus</th><th>Driver</th><th>Conductor</th><th>Pf</th><th>Status</th><th>Last stop</th><th>Seats</th><th /></tr></thead>
            <tbody>
              {data.trips.map((t) => (
                <tr key={t.trip_id}>
                  <td>{fmtTime(t.sched_dep)}</td>
                  <td>{fmtTime(t.sched_arr)}</td>
                  <td>{t.trip_id}</td>
                  <td>{t.route_name}</td>
                  <td>{t.registration_no}</td>
                  <td>{t.driver_name}</td>
                  <td>{t.conductor_name ?? <span className="muted">none</span>}</td>
                  <td>{t.platform_code ?? '-'}</td>
                  <td><Badge status={t.status} /><div className="small muted">{delayText(t.delay_min)}</div></td>
                  <td className="small">{t.last_location ? `${t.last_location.stop_name} (${fmtTime(t.last_location.reported_at)})` : '-'}</td>
                  <td>{t.booked_seats}/{t.capacity}{t.on_spot_seats > 0 && <div className="small muted">{t.on_spot_seats} on-spot</div>}</td>
                  <td>
                    {!['COMPLETED', 'CANCELLED'].includes(t.status) && (
                      <button className="btn danger" onClick={() => window.confirm(`Cancel trip ${t.trip_id}? Its bookings are cancelled too.`) && act(() => post(`/api/trips/${t.trip_id}/cancel`), `Trip ${t.trip_id} cancelled`)}>Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
