// TripPage.jsx: one trip for a passenger: live status and stops, seat map,
// and online booking (POST /api/trips/{id}/bookings, channel ONLINE).
// Updates arrive over WS /ws/trip/{id}; if that is down, the page polls
// GET /api/trips/{id}/status every 10 s.

import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../../lib/api.js';
import { useLive } from '../../lib/live.js';
import { requestId } from '../../lib/outbox.js';
import { useAuth } from '../../lib/auth.jsx';
import { Field, LiveIndicator, Message, errorText, useToast } from '../../components/ui.jsx';
import { SeatMap, StopTimeline, TripHeader } from '../../components/trip-parts.jsx';

const LIVE_TEXT = {
  'schedule.changed': 'The schedule of this trip has changed.',
  'trip.status.changed': 'Trip status changed.',
};

// TripPage: tripId = which trip; onBack returns to the list.
export default function TripPage({ tripId, onBack }) {
  const { user } = useAuth();
  const notify = useToast();
  const [trip, setTrip] = useState(null);
  const [seats, setSeats] = useState([]);
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // reload: fresh trip status and seat map from the API.
  const reload = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([get(`/api/trips/${tripId}/status`), get(`/api/trips/${tripId}/seats`)]);
      setTrip(t);
      setSeats(s);
    } catch (err) {
      setError(err);
    }
  }, [tripId]);

  useEffect(() => { reload(); }, [reload]);

  const mode = useLive(`/ws/trip/${tripId}`, {
    poll: reload,
    onMessage: (m) => {
      if (LIVE_TEXT[m.event]) notify(LIVE_TEXT[m.event]);
      reload();
    },
  });

  // book: one request with a fresh client_request_id. If the seat was taken
  // a moment earlier the server answers 409 SEAT_TAKEN: show it and refresh.
  async function book() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const b = await post(`/api/trips/${tripId}/bookings`, { seat_no: picked, passenger_name: name, client_request_id: requestId() });
      setResult(b);
      setPicked(null);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      reload();
    }
  }

  if (!trip) return <div className="stack"><button className="btn" onClick={onBack}>← Back</button><Message kind="error">{errorText(error)}</Message></div>;
  const bookable = ['SCHEDULED', 'RUNNING', 'DELAYED'].includes(trip.status);

  return (
    <div className="stack">
      <div className="row spread">
        <button className="btn" onClick={onBack}>← Back</button>
        <LiveIndicator mode={mode} />
      </div>
      <div className="card"><TripHeader trip={trip} /></div>
      <div className="grid two">
        <div className="card stack">
          <h3>Choose a seat</h3>
          <p className="muted small">{trip.seats_available} of {trip.capacity} seats free · fare from the route</p>
          <SeatMap seats={seats} picked={picked} onPick={setPicked} />
          {bookable ? (
            <div className="row" style={{ alignItems: 'end' }}>
              <Field label="Passenger name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
              <button className="btn primary" disabled={!picked || busy || !name.trim()} onClick={book}>
                {picked ? `Book seat ${picked}` : 'Pick a seat'}
              </button>
            </div>
          ) : <Message>This trip can no longer be booked ({trip.status.toLowerCase()}).</Message>}
          {result && <Message kind="ok">Booked! Seat {result.seat_no}, booking #{result.booking_id}, fare ₹{Number(result.fare).toFixed(0)}.</Message>}
          <Message kind="error">{errorText(error)}</Message>
        </div>
        <div className="card">
          <h3>Where is the bus?</h3>
          {!trip.last_location && <p className="muted small">The conductor has not checked in yet.</p>}
          <StopTimeline trip={trip} />
        </div>
      </div>
    </div>
  );
}
