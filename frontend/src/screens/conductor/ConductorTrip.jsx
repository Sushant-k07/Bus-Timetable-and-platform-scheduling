// ConductorTrip.jsx: work on one assigned trip.
//   Ticket  on-spot ticket: tap a seat, tap "Issue ticket" (with opening the
//           trip that is 3 actions; NFR-02 asks for 4 or fewer)
//   Stops   stop check-in instead of GPS: Arrived / Departed per stop
//   Report  live feedback: delay, breakdown, overcrowded, road block, on time
// Every action goes through the outbox (offline-safe, sent in order).

import { useCallback, useEffect, useState } from 'react';
import { get } from '../../lib/api.js';
import { useLive } from '../../lib/live.js';
import { nextSeq, requestId, safeStorage } from '../../lib/outbox.js';
import { Field, LiveIndicator, Message, Tabs, errorText } from '../../components/ui.jsx';
import { SeatMap, StopTimeline, TripHeader } from '../../components/trip-parts.jsx';

const storage = safeStorage();
const FEEDBACK = [
  ['DELAY', 'Running late'],
  ['BREAKDOWN', 'Bus breakdown'],
  ['OVERCROWDED', 'Overcrowded'],
  ['ROAD_BLOCK', 'Road blocked'],
  ['ON_TIME', 'All on time'],
];

// ConductorTrip: tripId to show; queue(item) sends an action via the outbox;
// version changes when a queued action finished (reload then).
export default function ConductorTrip({ tripId, queue, version, onBack }) {
  const [tab, setTab] = useState('ticket');
  const [trip, setTrip] = useState(null);
  const [seats, setSeats] = useState([]);
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState('');
  const [remark, setRemark] = useState('');
  const [error, setError] = useState(null);

  // reload: trip status and seat map.
  const reload = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([get(`/api/trips/${tripId}/status`), get(`/api/trips/${tripId}/seats`)]);
      setTrip(t);
      setSeats(s);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [tripId]);

  useEffect(() => { reload(); }, [reload, version]);
  const mode = useLive(`/ws/trip/${tripId}`, { poll: reload, onMessage: reload });

  // issueTicket: on-spot booking for the picked seat.
  function issueTicket() {
    const seat = picked;
    setPicked(null);
    setName('');
    // show the seat as taken straight away; the server has the final word
    setSeats((xs) => xs.map((s) => (s.seat_no === seat ? { ...s, status: 'BOOKED' } : s)));
    queue({
      id: requestId(), kind: 'ticket', label: `Ticket seat ${seat}`, method: 'POST',
      path: `/api/trips/${tripId}/bookings`,
      body: { seat_no: seat, passenger_name: name.trim() || undefined, channel: 'ON_SPOT', client_request_id: requestId() },
    });
  }

  // checkIn: Arrived / Departed at a stop, numbered now (seq_no) and stamped
  // with the time of the tap, so a late send still reports the right time.
  function checkIn(stop, event) {
    const seq_no = nextSeq(storage, tripId, trip.last_location?.seq_no ?? 0);
    queue({
      id: requestId(), kind: 'location', label: `${event === 'ARRIVED' ? 'Arrived at' : 'Departed'} ${stop.stop_name}`, method: 'POST',
      path: `/api/trips/${tripId}/location`,
      body: { stop_id: stop.stop_id, event, reported_at: new Date().toISOString(), seq_no },
    });
  }

  // report: live feedback; a breakdown is confirmed first.
  function report(type, label) {
    if (type === 'BREAKDOWN' && !window.confirm('Report a breakdown? The control room will look for a replacement bus.')) return;
    queue({
      id: requestId(), kind: 'feedback', label, method: 'POST',
      path: `/api/trips/${tripId}/feedback`,
      body: { type, remark: remark.trim() || undefined, client_request_id: requestId() },
    });
    setRemark('');
  }

  if (!trip) return <div className="stack"><button className="btn" onClick={onBack}>← My trips</button><Message kind="error">{errorText(error)}</Message></div>;
  const active = !['COMPLETED', 'CANCELLED'].includes(trip.status);

  return (
    <div className="stack">
      <div className="row spread">
        <button className="btn" onClick={onBack}>← My trips</button>
        <LiveIndicator mode={mode} />
      </div>
      <div className="card"><TripHeader trip={trip} /></div>
      {!active && <Message>This trip is {trip.status.toLowerCase()}; nothing more to do.</Message>}
      <Tabs tabs={[['ticket', 'Ticket'], ['stops', 'Stops'], ['report', 'Report']]} value={tab} onChange={setTab} />

      {tab === 'ticket' && (
        <div className="card stack">
          <p className="muted small">{trip.seats_available} seats free. Tap a seat, then issue the ticket.</p>
          <SeatMap seats={seats} picked={picked} onPick={setPicked} />
          <Field label="Passenger name (optional)"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
          <button className="btn primary big block" disabled={!picked || !active} onClick={issueTicket}>
            {picked ? `Issue ticket · seat ${picked}` : 'Tap a seat'}
          </button>
        </div>
      )}

      {tab === 'stops' && (
        <div className="card">
          <StopTimeline
            trip={trip}
            actions={(stop, i, lastIndex) => active && i >= lastIndex && (
              <span className="row">
                <button className="btn" onClick={() => checkIn(stop, 'ARRIVED')}>Arrived</button>
                {i < trip.stops.length - 1 && <button className="btn primary" onClick={() => checkIn(stop, 'DEPARTED')}>Departed</button>}
              </span>
            )}
          />
        </div>
      )}

      {tab === 'report' && (
        <div className="card stack">
          <Field label="Remark (optional)"><textarea rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={500} /></Field>
          {FEEDBACK.map(([type, label]) => (
            <button key={type} className={`btn big block ${type === 'BREAKDOWN' ? 'danger' : ''}`} disabled={!active} onClick={() => report(type, label)}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
