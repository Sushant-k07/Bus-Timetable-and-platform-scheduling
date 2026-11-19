// TripPage.jsx: one trip for a passenger: header, top-down seat map,
// sticky booking summary and the live route line. Updates arrive over
// WS /ws/trip/{id}; if that is down, GET /api/trips/{id}/status is polled
// every 10 s. A seat taken a moment earlier (409 SEAT_TAKEN) gives a
// friendly message and a fresh seat map.

import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../../api/client.js';
import { useLive } from '../../lib/live.js';
import { requestId } from '../../lib/outbox.js';
import { useAuth } from '../../lib/auth.jsx';
import { errorText } from '../../lib/errors.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import SeatMap from '../../components/SeatMap.jsx';
import RouteLine from '../../components/RouteLine.jsx';
import TicketCard from '../../components/TicketCard.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Notice, Skeleton } from '../../components/Feedback.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Back, Bus, Calendar, MapPin } from '../../components/icons/index.jsx';
import BookingSummary from './BookingSummary.jsx';
import './passenger.css';

const BOOKABLE = ['SCHEDULED', 'RUNNING', 'DELAYED'];

// TripPage: tripId = which trip; fare = known from the search row (the trip
// status endpoint does not carry it); onBack returns to the list.
export default function TripPage({ tripId, fare, onBack }) {
  const { user } = useAuth();
  const notify = useToast();
  const [trip, setTrip] = useState(null);
  const [seats, setSeats] = useState([]);
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState(null);

  // reload: fresh trip status and seat map. A seat the user picked that
  // someone else has just booked is un-picked.
  const reload = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([get(`/api/trips/${tripId}/status`), get(`/api/trips/${tripId}/seats`)]);
      setTrip(t);
      setSeats(s);
      setPicked((p) => (s.find((x) => x.seat_no === p)?.status === 'BOOKED' ? null : p));
    } catch (err) {
      setError(err);
    }
  }, [tripId]);

  useEffect(() => { reload(); }, [reload]);
  useLive(`/ws/trip/${tripId}`, {
    poll: reload,
    onMessage: (m) => {
      if (m.event === 'schedule.changed') notify('The schedule of this trip has changed.', 'info');
      if (m.event === 'trip.status.changed') notify(`Trip status: ${m.payload.status.toLowerCase()}.`, 'info');
      reload();
    },
  });

  // book: one request with a fresh client_request_id (a resend is harmless).
  async function book() {
    setBusy(true);
    setError(null);
    try {
      const b = await post(`/api/trips/${tripId}/bookings`, { seat_no: picked, passenger_name: name.trim(), client_request_id: requestId() });
      setTicket({ ...b, passenger_name: name.trim() });
      setPicked(null);
    } catch (err) {
      setError(err);
      if (err.code === 'SEAT_TAKEN') setPicked(null);
    } finally {
      setBusy(false);
      reload();
    }
  }

  if (!trip) {
    return (
      <div className="stack">
        <div><Button variant="ghost" icon={Back} onClick={onBack}>Back</Button></div>
        {error ? <Notice kind="error">{errorText(error)}</Notice> : <Card><Skeleton rows={5} /></Card>}
      </div>
    );
  }
  const bookable = BOOKABLE.includes(trip.status);

  return (
    <div className="stack">
      <div><Button variant="ghost" icon={Back} onClick={onBack}>Back to results</Button></div>
      <Card>
        <div className="trip-head">
          <div>
            <h1>{trip.route_name}</h1>
            <div className="trip-meta num">
              <span><Calendar size={16} />{fmtDate(trip.sched_dep)}, {fmtTime(trip.sched_dep)} – {fmtTime(trip.sched_arr)}</span>
              <span><Bus size={16} />{trip.registration_no}</span>
              {trip.platform_code && <span><MapPin size={16} />Platform {trip.platform_code}</span>}
            </div>
          </div>
          <Chip status={trip.status} delay={trip.delay_min} />
        </div>
      </Card>
      <div className="split">
        <Card title="Choose your seat" subtitle={`${trip.seats_available} of ${trip.capacity} seats available`}>
          <SeatMap seats={seats} picked={picked} onPick={setPicked} disabled={!bookable} />
        </Card>
        <div className="stack sticky">
          <BookingSummary trip={trip} fare={fare} picked={picked} name={name} setName={setName}
            bookable={bookable} busy={busy} error={error} onBook={book} />
          <Card title="Live journey"><RouteLine trip={trip} /></Card>
        </div>
      </div>
      <Modal open={Boolean(ticket)} onClose={() => setTicket(null)} title="Booking confirmed" wide
        footer={<Button variant="primary" size="lg" onClick={() => setTicket(null)}>Done</Button>}>
        {ticket && <TicketCard booking={ticket} trip={trip} />}
      </Modal>
    </div>
  );
}
