// MyBookings.jsx: the passenger's bookings as ticket cards
// (GET /api/bookings/mine), with Track trip and Cancel (after a confirm
// step, POST /api/bookings/{id}/cancel). Active tickets come first.

import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../../api/client.js';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import TicketCard from '../../components/TicketCard.jsx';
import { useConfirm } from '../../components/Modal.jsx';
import { useToast } from '../../components/Toast.jsx';
import { EmptyState, Notice, Skeleton } from '../../components/Feedback.jsx';
import { MapPin, XCircle } from '../../components/icons/index.jsx';
import { fmtTime } from '../../lib/format.js';
import './passenger.css';

// MyBookings: onOpen({ trip_id, fare }) opens the live trip page.
export default function MyBookings({ onOpen }) {
  const confirm = useConfirm();
  const notify = useToast();
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => get('/api/bookings/mine').then(setBookings).catch(setError), []);
  useEffect(() => { load(); }, [load]);

  // cancel: confirm, cancel, reload.
  async function cancel(b) {
    const ok = await confirm({
      title: 'Cancel this ticket?',
      body: `Seat ${b.seat_no} on the ${fmtTime(b.sched_dep)} ${b.route_name} will be released for other passengers.`,
      confirmLabel: 'Cancel ticket', cancelLabel: 'Keep ticket', danger: true,
    });
    if (!ok) return;
    try {
      await post(`/api/bookings/${b.booking_id}/cancel`);
      notify('Ticket cancelled.', 'ok');
    } catch (err) {
      setError(err);
    }
    load();
  }

  if (!bookings) return error ? <Notice kind="error">{errorText(error)}</Notice> : <Card><Skeleton rows={4} /></Card>;
  const sorted = [...bookings].sort((a, b) => (a.status === 'CONFIRMED' ? 0 : 1) - (b.status === 'CONFIRMED' ? 0 : 1));
  return (
    <div className="stack">
      <Notice kind="error">{errorText(error)}</Notice>
      {sorted.length === 0 ? (
        <Card><EmptyState>No tickets yet. Search for a trip to book your first seat.</EmptyState></Card>
      ) : (
        <div className="tickets">
          {sorted.map((b) => (
            <TicketCard key={b.booking_id} booking={b} trip={b}>
              <Button icon={MapPin} onClick={() => onOpen({ trip_id: b.trip_id, fare: b.fare })}>Track bus</Button>
              {b.status === 'CONFIRMED' && <Button variant="danger" icon={XCircle} onClick={() => cancel(b)}>Cancel</Button>}
            </TicketCard>
          ))}
        </div>
      )}
    </div>
  );
}
