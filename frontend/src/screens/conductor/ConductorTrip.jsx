// ConductorTrip.jsx: work on one assigned trip. Header with the next stop,
// then three tabs:
//   Check in  stop check-in replaces GPS: one big button for the next stop
//   Ticket    on-spot sale: tap seat, Issue ticket (3 actions with opening
//             the trip; NFR-02 allows 4)
//   Report    live feedback chips + note; late / breakdown confirmed first
// Every action goes through the outbox (offline-safe, sent in order). A
// check-in still queued counts as done for the next-stop display.

import { useCallback, useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { useLive } from '../../lib/live.js';
import { nextSeq, requestId, safeStorage } from '../../lib/outbox.js';
import { errorText } from '../../lib/errors.js';
import { laterCheck, nextCheckIn } from '../../components/routeProgress.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Tabs from '../../components/Tabs.jsx';
import { Notice, Skeleton } from '../../components/Feedback.jsx';
import { Alert, Back, MapPin, Ticket } from '../../components/icons/index.jsx';
import TripHeader from './TripHeader.jsx';
import CheckInPanel from './CheckInPanel.jsx';
import OnSpotPanel from './OnSpotPanel.jsx';
import ReportPanel from './ReportPanel.jsx';

const storage = safeStorage();

// ConductorTrip: queue(item) sends via the outbox; version changes when a
// queued action finished (reload then).
export default function ConductorTrip({ tripId, queue, version, onBack }) {
  const [tab, setTab] = useState('checkin');
  const [trip, setTrip] = useState(null);
  const [seats, setSeats] = useState([]);
  const [localCheck, setLocalCheck] = useState(null);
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
  useLive(`/ws/trip/${tripId}`, { poll: reload, onMessage: reload });

  if (!trip) {
    return (
      <div className="stack">
        <div><Button variant="ghost" icon={Back} onClick={onBack}>My trips</Button></div>
        {error ? <Notice kind="error">{errorText(error)}</Notice> : <Card><Skeleton rows={4} /></Card>}
      </div>
    );
  }

  const check = laterCheck(trip.stops, trip.last_location, localCheck);
  const view = { ...trip, last_location: check };
  const next = nextCheckIn(trip.stops, check);
  const active = !['COMPLETED', 'CANCELLED'].includes(trip.status);

  // checkIn: numbered now (seq_no) and stamped with the time of the tap, so
  // a late send still reports the right time.
  function checkIn(stop, event) {
    const seq_no = nextSeq(storage, tripId, trip.last_location?.seq_no ?? 0);
    const reported_at = new Date().toISOString();
    setLocalCheck({ stop_id: stop.stop_id, stop_name: stop.stop_name, event, reported_at, seq_no });
    queue({
      id: requestId(), kind: 'location', label: `${event === 'ARRIVED' ? 'Arrived at' : 'Departed'} ${stop.stop_name}`,
      method: 'POST', path: `/api/trips/${tripId}/location`, body: { stop_id: stop.stop_id, event, reported_at, seq_no },
    });
  }

  // issueTicket: on-spot booking; the seat greys out at once, the server has the final word.
  function issueTicket(seat_no, passenger_name) {
    setSeats((xs) => xs.map((s) => (s.seat_no === seat_no ? { ...s, status: 'BOOKED' } : s)));
    queue({
      id: requestId(), kind: 'ticket', label: `Ticket seat ${seat_no}`, method: 'POST', path: `/api/trips/${tripId}/bookings`,
      body: { seat_no, passenger_name: passenger_name || undefined, channel: 'ON_SPOT', client_request_id: requestId() },
    });
  }

  // report: live feedback (confirmation is handled by the panel).
  function report(type, label, remark) {
    queue({
      id: requestId(), kind: 'feedback', label, method: 'POST', path: `/api/trips/${tripId}/feedback`,
      body: { type, remark: remark || undefined, client_request_id: requestId() },
    });
  }

  return (
    <div className="stack">
      <div><Button variant="ghost" icon={Back} onClick={onBack}>My trips</Button></div>
      <TripHeader trip={trip} next={next} />
      {!active && <Notice kind="info">This trip is {trip.status.toLowerCase()}. Nothing more to do.</Notice>}
      <Tabs big label="Trip actions" value={tab} onChange={setTab}
        tabs={[['checkin', 'Check in', MapPin], ['ticket', 'Ticket', Ticket], ['report', 'Report', Alert]]} />
      {tab === 'checkin' && <CheckInPanel trip={view} next={next} active={active} onCheckIn={checkIn} />}
      {tab === 'ticket' && <OnSpotPanel trip={trip} seats={seats} active={active} onIssue={issueTicket} />}
      {tab === 'report' && <ReportPanel active={active} onReport={report} />}
    </div>
  );
}
