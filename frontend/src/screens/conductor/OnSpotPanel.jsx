// OnSpotPanel.jsx: on-spot ticket (FR-10). Tap a seat, optionally type the
// passenger's name, Issue ticket. The booking is sent with channel ON_SPOT
// and shares one seat inventory with online bookings (NFR-08).

import { useState } from 'react';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import SeatMap from '../../components/SeatMap.jsx';
import { Field } from '../../components/Feedback.jsx';
import { Ticket } from '../../components/icons/index.jsx';
import { freeCount } from '../../components/seatState.js';

// OnSpotPanel: onIssue(seat_no, passenger_name) queues the booking.
export default function OnSpotPanel({ seats, active, onIssue }) {
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState('');

  // issue: hand over to the trip screen, then clear the form for the next passenger.
  function issue() {
    onIssue(picked, name.trim());
    setPicked(null);
    setName('');
  }

  return (
    <Card title="On-spot ticket" subtitle={`${freeCount(seats)} seats free. Tap a seat, then issue the ticket.`}>
      <div className="stack">
        <SeatMap seats={seats} picked={picked} onPick={setPicked} disabled={!active} size="lg" />
        <Field label="Passenger name (optional)"><input className="c-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
        <Button variant="primary" size="lg" block icon={Ticket} className="c-bigbtn" disabled={!picked || !active} onClick={issue}>
          {picked ? `Issue ticket · seat ${picked}` : 'Tap a seat first'}
        </Button>
      </div>
    </Card>
  );
}
