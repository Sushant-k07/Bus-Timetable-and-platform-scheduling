// TicketCard.jsx: a booking shown as a bus ticket: route and times on top,
// a notched dashed tear line, then seat, fare, booking id and a CSS-only
// QR-style block (decorative, not a real code).
import Chip from './Chip.jsx';
import { fmtDate, fmtTime, money } from '../lib/format.js';
import './TicketCard.css';

// qrCells: a fixed 9 x 9 on/off pattern derived from the booking id, so each
// ticket looks different but the same ticket always looks the same. Three
// solid 3 x 3 corner squares (with an empty gap around them) make it read
// as a QR-style code at a glance.
export function qrCells(id, size = 9) {
  let x = (Number(id) * 2654435761) >>> 0;
  const inCorner = (r, c, gap) => {
    const lo = (v) => v < 3 + gap;
    const hi = (v) => v >= size - 3 - gap;
    return (lo(r) && lo(c)) || (lo(r) && hi(c)) || (hi(r) && lo(c));
  };
  const cells = [];
  for (let i = 0; i < size * size; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    const r = Math.floor(i / size);
    const c = i % size;
    if (inCorner(r, c, 0)) cells.push(true);           // corner square
    else if (inCorner(r, c, 1)) cells.push(false);     // quiet gap around it
    else cells.push((x >>> 16) % 2 === 1);             // pseudo-random body
  }
  return cells;
}

// TicketCard: booking = { booking_id, seat_no, fare, status, channel?,
// passenger_name? }; trip = { route_name, sched_dep, sched_arr?, trip_status?,
// delay_min? }; children = action buttons under the ticket.
export default function TicketCard({ booking, trip, children }) {
  const cancelled = booking.status === 'CANCELLED';
  return (
    <article className={`ticket ${cancelled ? 'ticket-void' : ''}`} aria-label={`Ticket ${booking.booking_id}, ${trip.route_name}, seat ${booking.seat_no}`}>
      <div className="ticket-top">
        <div className="row spread">
          <span className="ticket-kicker">Bus ticket</span>
          <Chip status={booking.status} />
        </div>
        <h3 className="ticket-route">{trip.route_name}</h3>
        <div className="ticket-times num">
          <span><b className="mono">{fmtTime(trip.sched_dep)}</b>{trip.sched_arr && <> → <b className="mono">{fmtTime(trip.sched_arr)}</b></>}</span>
          <span className="muted">{fmtDate(trip.sched_dep)}</span>
        </div>
        {trip.trip_status && trip.trip_status !== 'SCHEDULED' && <Chip status={trip.trip_status} delay={trip.delay_min} />}
      </div>
      <div className="ticket-tear" aria-hidden="true" />
      <div className="ticket-bottom">
        <dl className="ticket-facts num">
          <div><dt>Seat</dt><dd className="mono">{booking.seat_no}</dd></div>
          <div><dt>Fare</dt><dd>{money(booking.fare)}</dd></div>
          <div><dt>Booking</dt><dd className="mono">#{booking.booking_id}</dd></div>
          {booking.passenger_name && <div className="ticket-wide"><dt>Passenger</dt><dd>{booking.passenger_name}</dd></div>}
        </dl>
        <div className="ticket-qr" aria-hidden="true">
          {qrCells(booking.booking_id).map((on, i) => <span key={i} className={on ? 'on' : ''} />)}
        </div>
      </div>
      {children && <div className="ticket-actions">{children}</div>}
    </article>
  );
}
