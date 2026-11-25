// TripCard.jsx: one bus in the search results, laid out like a train-ticket
// result: name line with status, times with the journey line, a Schedule
// link, then one box per seat kind (Window / Aisle / Back bench) with the
// fare and live free count from the trip's seat map. Green boxes can be
// booked; red ones say why not. Clicking a box opens the seat map.

import { useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { duration, fmtTime, money } from '../../lib/format.js';
import Chip from '../../components/Chip.jsx';
import { seatGroups } from '../../components/seatState.js';

const BOOKABLE = ['SCHEDULED', 'RUNNING', 'DELAYED'];
const NOT_BOOKABLE = { COMPLETED: 'Trip completed', CANCELLED: 'Trip cancelled', BREAKDOWN: 'Bus broke down' };

// TripCard: trip = one row of GET /api/routes; fromName / toName for the
// times line; onOpen({ trip_id, fare }) opens the trip page.
export default function TripCard({ trip, fromName, toName, onOpen }) {
  const [groups, setGroups] = useState(null);
  const [at, setAt] = useState(null);
  const open = () => onOpen({ trip_id: trip.trip_id, fare: trip.fare });
  const bookable = BOOKABLE.includes(trip.status);

  useEffect(() => {
    get(`/api/trips/${trip.trip_id}/seats`).then((s) => { setGroups(seatGroups(s)); setAt(new Date()); }).catch(() => setGroups([]));
  }, [trip.trip_id, trip.available_seats]);

  return (
    <article className="tcard reveal-in">
      <div className="tcard-top">
        <h3 className="tcard-name"><span className="num">Trip {trip.trip_id}</span> {trip.route_name}</h3>
        <Chip status={trip.status} delay={trip.delay_min} />
      </div>
      <div className="tcard-times">
        <span><b className="mono">{fmtTime(trip.dep)}</b> {fromName}</span>
        <span className="tcard-line" aria-label={`journey time ${duration(trip.dep, trip.arr)}`}><i /><em>{duration(trip.dep, trip.arr)}</em><i /></span>
        <span><b className="mono">{fmtTime(trip.arr)}</b> {toName}</span>
        <button type="button" className="tcard-sched" onClick={open}>Schedule</button>
      </div>
      <div className="tcard-boxes">
        {!groups && [0, 1].map((k) => <span key={k} className="sbox sbox-wait" aria-hidden="true" />)}
        {groups?.map((g) => {
          const state = !bookable ? 'no' : g.free > 0 ? 'ok' : 'no';
          const title = !bookable ? (NOT_BOOKABLE[trip.status] ?? 'Not bookable') : g.free > 0 ? `Available ${g.free}` : 'Full';
          const sub = !bookable ? 'No more booking' : g.free > 0 ? `of ${g.total} seats` : 'Try another seat kind';
          return (
            <div key={g.key} className="sbox-wrap">
              <span className="sbox-when">{at ? `updated ${fmtTime(at)}` : ''}</span>
              <button type="button" className={`sbox sbox-${state}`} disabled={state !== 'ok'} onClick={open}
                aria-label={`${g.label} seats, ${money(trip.fare)}: ${title}`}>
                <span className="sbox-head"><b>{g.label}</b><span className="num">{money(trip.fare)}</span></span>
                <span className="sbox-title">{title}</span>
                <span className="sbox-sub">{sub}</span>
              </button>
            </div>
          );
        })}
      </div>
      {trip.available_seats === 0 && trip.next_available && (
        <p className="tcard-next">Full. Next bus with seats: <button type="button" className="link-btn" onClick={() => onOpen({ trip_id: trip.next_available.trip_id, fare: trip.fare })}>{fmtTime(trip.next_available.dep)}</button></p>
      )}
    </article>
  );
}
