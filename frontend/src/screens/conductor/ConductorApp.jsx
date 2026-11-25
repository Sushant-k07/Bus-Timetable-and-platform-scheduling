// ConductorApp.jsx: conductor screen (phone first, 48 px touch targets).
// Lists the trips assigned to this conductor (GET /api/conductor/trips) and
// opens one. Owns the offline outbox, so queued actions keep being sent
// (in order) while the conductor moves between trips (handbook 4.14).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, get } from '../../api/client.js';
import { createOutbox, safeStorage } from '../../lib/outbox.js';
import { delayText, todayISO } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import AppShell from '../../components/AppShell.jsx';
import Card from '../../components/Card.jsx';
import Button from '../../components/Button.jsx';
import { EmptyState, Field, Notice, Skeleton } from '../../components/Feedback.jsx';
import { useToast } from '../../components/Toast.jsx';
import TripListItem from './TripListItem.jsx';
import ConductorTrip from './ConductorTrip.jsx';
import './conductor.css';

const storage = safeStorage();
const RETRY_MS = 15_000;

// describe: toast text for the server's answer to a queued action.
function describe(item, outcome) {
  if (!outcome.ok) return [`${item.label}: ${errorText(outcome.error)}`, 'error'];
  const d = outcome.data;
  if (item.kind === 'location') {
    return d.accepted ? [`${item.label}: saved, ${delayText(d.delay_min)}`, 'ok'] : [`${item.label}: ignored (older than the last check-in)`, 'info'];
  }
  if (item.kind === 'ticket') return [`Ticket issued: seat ${d.seat_no}`, 'ok'];
  return [`${item.label}: sent to the control room`, 'ok'];
}

// ConductorApp: trip list, or the open trip.
export default function ConductorApp({ user, onLogout }) {
  const notify = useToast();
  const [date, setDate] = useState(todayISO());
  const [trips, setTrips] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(0);
  const [version, setVersion] = useState(0); // bumps when a queued action finished

  const outbox = useMemo(() => createOutbox({
    storage,
    key: `outbox:conductor:${user.conductor_id}`,
    send: (item) => api(item.method, item.path, item.body),
    onResult: (item, outcome) => { notify(...describe(item, outcome)); setVersion((v) => v + 1); },
  }), [user.conductor_id, notify]);

  // flush: try to send what is queued; remember how many still wait.
  const flush = useCallback(async () => setPending((await outbox.flush()).pending), [outbox]);

  // queue: add a numbered action to the outbox and try to send it now.
  const queue = useCallback(async (item) => {
    const r = await outbox.add(item);
    setPending(r.pending);
    if (!r.sent) notify(`${item.label}: no network. Saved on this phone, it will be sent automatically.`, 'info');
  }, [outbox, notify]);

  useEffect(() => {
    flush();
    const timer = setInterval(flush, RETRY_MS);
    window.addEventListener('online', flush);
    return () => { clearInterval(timer); window.removeEventListener('online', flush); };
  }, [flush]);

  const loadTrips = useCallback(() => get(`/api/conductor/trips?date=${date}`).then((t) => { setTrips(t); setError(null); }).catch(setError), [date]);
  useEffect(() => { loadTrips(); }, [loadTrips, version]);

  const banner = pending > 0 && (
    <Notice kind="info" action={<Button onClick={flush}>Send now</Button>}>
      {pending} action{pending > 1 ? 's' : ''} waiting for network. They will be sent in order.
    </Notice>
  );

  return (
    <AppShell roleLabel="Conductor" userName={user.name} onLogout={onLogout} narrow>
      {banner}
      {openId ? (
        <ConductorTrip key={openId} tripId={openId} queue={queue} version={version} onBack={() => { setOpenId(null); loadTrips(); }} />
      ) : (
        <>
          <div className="page-head">
            <div><h1>My trips</h1><p>Trips assigned to you. Tap one to start.</p></div>
            <Field label="Day"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <Notice kind="error">{errorText(error)}</Notice>
          {!trips && !error && <Card><Skeleton rows={3} height={40} /></Card>}
          {trips?.length === 0 && <Card><EmptyState>No trips assigned to you on this day. Sample trips run every day for a week from the last database reset.</EmptyState></Card>}
          <ul className="c-triplist">
            {trips?.map((t) => <TripListItem key={t.trip_id} trip={t} onOpen={() => setOpenId(t.trip_id)} />)}
          </ul>
        </>
      )}
    </AppShell>
  );
}
