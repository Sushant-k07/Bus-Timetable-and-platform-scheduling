// BookingSummary.jsx: the sticky panel beside the seat map: chosen seat,
// fare, passenger name and the Book button, plus any booking error.

import { errorText } from '../../lib/errors.js';
import { fmtTime, money } from '../../lib/format.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import { Field, Notice } from '../../components/Feedback.jsx';
import { Ticket } from '../../components/icons/index.jsx';

// BookingSummary: all state lives in TripPage; this only shows it.
export default function BookingSummary({ trip, fare, picked, name, setName, bookable, busy, error, onBook }) {
  return (
    <Card title="Your booking">
      <div className="stack">
        <dl className="summary-rows num">
          <dt>Departure</dt><dd>{fmtTime(trip.sched_dep)}</dd>
          <dt>Seat</dt><dd>{picked ? <span className="summary-seat">{picked}</span> : <span className="muted">Not chosen</span>}</dd>
          <dt>Fare</dt><dd>{fare != null ? money(fare) : <span className="muted">Shown on your ticket</span>}</dd>
        </dl>
        {bookable ? (
          <>
            <Field label="Passenger name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" /></Field>
            <Button variant="primary" size="lg" block icon={Ticket} disabled={!picked || busy || !name.trim()} onClick={onBook}>
              {busy ? 'Booking…' : picked ? `Book seat ${picked}` : 'Choose a seat first'}
            </Button>
          </>
        ) : (
          <Notice kind="info">This trip can no longer be booked ({trip.status.toLowerCase()}).</Notice>
        )}
        <Notice kind="error">{errorText(error)}</Notice>
      </div>
    </Card>
  );
}
