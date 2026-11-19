// SeatMap.jsx: top-down bus layout (front with door and driver, 2 + aisle +
// 2 rows, bench at the back). Seats: available (outline), selected (bus
// yellow), booked (grey, disabled). Each seat is a button with a full
// aria-label, so the map works by keyboard and screen reader.
import { Wheel } from './icons/index.jsx';
import { seatLayout, seatView } from './seatState.js';
import './SeatMap.css';

const VIEW_TEXT = { available: 'available', selected: 'selected', booked: 'already booked' };

// Seat: one seat button.
function Seat({ seat, picked, onPick, disabled }) {
  const view = seatView(seat, picked);
  return (
    <button type="button" className={`seat seat-${view}`} disabled={view === 'booked' || disabled}
      aria-pressed={view === 'selected'} aria-label={`Seat ${seat.seat_no}, ${VIEW_TEXT[view]}`}
      onClick={() => onPick(seat.seat_no)}>
      {seat.seat_no}
    </button>
  );
}

// SeatMap: seats = [{ seat_no, status }]; picked = chosen seat_no;
// onPick(seat_no); disabled = map is read-only (trip not bookable).
export default function SeatMap({ seats, picked, onPick, disabled, size = 'md' }) {
  const rows = seatLayout(seats);
  const seat = (s) => <Seat key={s.seat_no} seat={s} picked={picked} onPick={onPick} disabled={disabled} />;
  return (
    <div className={`seatmap seatmap-${size}`}>
      <div className="bus" role="group" aria-label="Seat map, front of the bus at the top">
        <div className="bus-front">
          <span className="bus-door">Door</span>
          <span className="bus-driver" title="Driver"><Wheel size={20} /><span className="sr-only">Driver</span></span>
        </div>
        <div className="bus-rows">
          {rows.map((r, i) => (r.bench
            ? <div key={i} className="bus-row bus-bench">{r.bench.map(seat)}</div>
            : (
              <div key={i} className="bus-row">
                <div className="bus-side">{r.left.map(seat)}</div>
                <div className="bus-aisle" aria-hidden="true" />
                <div className="bus-side">{r.right.map(seat)}</div>
              </div>
            )))}
        </div>
      </div>
      <ul className="seat-legend" aria-label="Legend">
        <li><span className="seat seat-available" aria-hidden="true" />Available</li>
        <li><span className="seat seat-selected" aria-hidden="true" />Selected</li>
        <li><span className="seat seat-booked" aria-hidden="true" />Booked</li>
      </ul>
    </div>
  );
}
