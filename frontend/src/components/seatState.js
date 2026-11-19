// seatState.js: seat-map logic, kept apart from the component so it can be
// tested without a browser.

// seatLayout: arranges seats as a bus seen from above: rows of 2 + aisle + 2.
// Real buses end in a bench across the aisle, so when 1 or 2 seats are left
// over they join the last row as a back bench (40 seats -> 10 rows;
// 50 seats -> 11 rows + a bench of 6). Seats are ordered by seat_no.
// Returns [{ left: [seat, seat], right: [seat, seat] } | { bench: [seats] }].
export function seatLayout(seats) {
  const sorted = [...seats].sort((a, b) => a.seat_no - b.seat_no);
  const rows = [];
  for (let i = 0; i < sorted.length; i += 4) rows.push(sorted.slice(i, i + 4));
  const last = rows.at(-1);
  if (rows.length > 1 && last.length <= 2) {
    rows.pop();
    rows[rows.length - 1] = [...rows.at(-1), ...last];
  }
  return rows.map((r) => (r.length > 4 ? { bench: r } : { left: r.slice(0, 2), right: r.slice(2) }));
}

// seatView: what a seat looks like: 'booked' (taken, cannot be picked),
// 'selected' (the one the user picked) or 'available'.
export function seatView(seat, picked) {
  if (seat.status === 'BOOKED') return 'booked';
  return seat.seat_no === picked ? 'selected' : 'available';
}

// freeCount: how many seats can still be picked.
export function freeCount(seats) {
  return seats.filter((s) => s.status !== 'BOOKED').length;
}
