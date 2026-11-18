// MyBookings.jsx: the passenger's own bookings (GET /api/bookings/mine),
// with cancel (POST /api/bookings/{id}/cancel) and a link to track the trip.

import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../../lib/api.js';
import { delayText, fmtDate, fmtTime } from '../../lib/format.js';
import { Badge, Message, errorText } from '../../components/ui.jsx';

// MyBookings: list; onOpen(trip_id) opens the trip page.
export default function MyBookings({ onOpen }) {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => get('/api/bookings/mine').then(setBookings).catch(setError), []);
  useEffect(() => { load(); }, [load]);

  // cancel: after a confirmation, cancels and reloads the list.
  async function cancel(b) {
    if (!window.confirm(`Cancel seat ${b.seat_no} on ${b.route_name}?`)) return;
    setError(null);
    try {
      await post(`/api/bookings/${b.booking_id}/cancel`);
    } catch (err) {
      setError(err);
    }
    load();
  }

  if (!bookings) return <Message kind="error">{errorText(error)}</Message>;
  return (
    <div className="stack">
      <Message kind="error">{errorText(error)}</Message>
      {bookings.length === 0 && <Message>No bookings yet. Search for a trip to book a seat.</Message>}
      {bookings.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Departs</th><th>Route</th><th>Seat</th><th>Fare</th><th>Booking</th><th>Trip</th><th /></tr></thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.booking_id}>
                  <td>{fmtDate(b.sched_dep)}</td>
                  <td>{fmtTime(b.sched_dep)}</td>
                  <td>{b.route_name}</td>
                  <td>{b.seat_no}</td>
                  <td>₹{Number(b.fare).toFixed(0)}</td>
                  <td><Badge status={b.status} /></td>
                  <td><Badge status={b.trip_status} /> <span className="small muted">{delayText(b.delay_min)}</span></td>
                  <td className="row">
                    <button className="btn" onClick={() => onOpen(b.trip_id)}>Track</button>
                    {b.status === 'CONFIRMED' && <button className="btn danger" onClick={() => cancel(b)}>Cancel</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
