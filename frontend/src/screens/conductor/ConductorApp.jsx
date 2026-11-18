// ConductorApp.jsx: conductor screen (phone first). Shows the trips
// assigned to this conductor (GET /api/conductor/trips) and opens one.
// Owns the offline outbox, so queued actions keep being sent while the
// conductor moves between trips.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, get } from '../../lib/api.js';
import { createOutbox, safeStorage } from '../../lib/outbox.js';
import { delayText, fmtTime, todayISO } from '../../lib/format.js';
import { Badge, Field, Message, errorText, useToast } from '../../components/ui.jsx';
import ConductorTrip from './ConductorTrip.jsx';

const storage = safeStorage();
const RETRY_MS = 15_000;

// describe: a short text for the result of a queued action (shown as a toast).
function describe(item, outcome) {
  if (!outcome.ok) {
    const e = outcome.error;
    return [`${item.label}: ${e.code === 'SEAT_TAKEN' ? 'seat already taken' : errorText(e)}`, 'error'];
  }
  const d = outcome.data;
  if (item.kind === 'location') {
    return d.accepted ? [`${item.label}: saved, ${delayText(d.delay_min)} (${d.trip_status})`, 'ok'] : [`${item.label}: ignored (older than last check-in)`, 'info'];
  }
  if (item.kind === 'ticket') return [`Ticket issued: seat ${d.seat_no}, ₹${Number(d.fare).toFixed(0)}`, 'ok'];
  return [`${item.label}: sent to control room`, 'ok'];
}

// ConductorApp: trip list or the open trip.
export default function ConductorApp({ user }) {
  const notify = useToast();
  const [date, setDate] = useState(todayISO());
  const [trips, setTrips] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(0);
  const [version, setVersion] = useState(0); // bumps when a queued action finished

  // The outbox: sends with the API helper; results become toasts.
  const outbox = useMemo(() => createOutbox({
    storage,
    key: `outbox:conductor:${user.conductor_id}`,
    send: (item) => api(item.method, item.path, item.body),
    onResult: (item, outcome) => {
      const [text, kind] = describe(item, outcome);
      notify(text, kind);
      setVersion((v) => v + 1);
    },
  }), [user.conductor_id, notify]);

  // flush: try to send queued actions; remember how many are still waiting.
  const flush = useCallback(async () => {
    const r = await outbox.flush();
    setPending(r.pending);
  }, [outbox]);

  // queue: add an action (already numbered) to the outbox and try to send it.
  const queue = useCallback(async (item) => {
    const r = await outbox.add(item);
    setPending(r.pending);
    if (!r.sent) notify(`${item.label}: no network, saved on this phone and will be sent automatically`, 'info');
  }, [outbox, notify]);

  // Retry when the phone comes back online, and every 15 s anyway.
  useEffect(() => {
    flush();
    const timer = setInterval(flush, RETRY_MS);
    window.addEventListener('online', flush);
    return () => { clearInterval(timer); window.removeEventListener('online', flush); };
  }, [flush]);

  const loadTrips = useCallback(() => get(`/api/conductor/trips?date=${date}`).then(setTrips).catch(setError), [date]);
  useEffect(() => { loadTrips(); }, [loadTrips, version]);

  const banner = pending > 0 && (
    <Message kind="info">{pending} action{pending > 1 ? 's' : ''} waiting for network. They will be sent in order. <button className="link" onClick={flush}>Try now</button></Message>
  );

  if (openId) {
    return (
      <div className="stack">
        {banner}
        <ConductorTrip tripId={openId} queue={queue} version={version} onBack={() => { setOpenId(null); loadTrips(); }} />
      </div>
    );
  }

  return (
    <div className="stack">
      {banner}
      <div className="row spread">
        <h1>My trips</h1>
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Message kind="error">{errorText(error)}</Message>
      {trips && trips.length === 0 && <Message>No trips assigned to you on this day. (Sample trips run on 20 Nov 2026.)</Message>}
      {trips?.map((t) => (
        <button key={t.trip_id} className="card btn block" style={{ textAlign: 'left' }} onClick={() => setOpenId(t.trip_id)}>
          <div className="row spread">
            <b>{fmtTime(t.sched_dep)} {t.route_name}</b>
            <Badge status={t.status} />
          </div>
          <div className="muted small">
            Trip {t.trip_id} · Bus {t.registration_no} · {t.booked_seats}/{t.capacity} seats sold · {delayText(t.delay_min)}
            {t.last_location ? ` · last: ${t.last_location.stop_name}` : ''}
          </div>
        </button>
      ))}
    </div>
  );
}
