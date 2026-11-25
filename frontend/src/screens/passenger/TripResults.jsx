// TripResults.jsx: the search results page. Header with the journey and a
// count, the week date strip, quick filters (switches), a free-cancellation
// note, and one TripCard per bus.

import { useState } from 'react';
import { fmtTime } from '../../lib/format.js';
import { EmptyState, Skeleton } from '../../components/Feedback.jsx';
import { CheckCircle } from '../../components/icons/index.jsx';
import DateStrip from './DateStrip.jsx';
import TripCard from './TripCard.jsx';

const FILTERS = [
  ['seats', 'Seats available', (t) => t.available_seats > 0],
  ['ontime', 'On time only', (t) => !t.delay_min && !['BREAKDOWN', 'CANCELLED'].includes(t.status)],
  ['morning', 'Before 10:00', (t) => fmtTime(t.dep) < '10:00'],
];

// Toggle: a labelled on/off switch.
function Toggle({ on, label, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`toggle ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
      <span className="toggle-track" aria-hidden="true"><span className="toggle-knob" /></span>{label}
    </button>
  );
}

// TripResults: q = { from, to, date }; results = trips or null; onDate(iso)
// searches another day; onOpen opens a trip.
export default function TripResults({ q, fromName, toName, results, loading, onDate, onOpen }) {
  const [on, setOn] = useState({});
  const shown = (results ?? []).filter((t) => FILTERS.every(([k, , test]) => !on[k] || test(t)));
  const count = results?.length ?? 0;
  return (
    <section className="results" aria-label="Search results">
      <h2 className="results-title">{fromName} to {toName} buses</h2>
      <p className="results-sub">{loading ? 'Searching…' : `${count} ${count === 1 ? 'bus' : 'buses'} found between ${fromName} and ${toName}`}</p>

      <div className="results-panel">
        <DateStrip from={q.from} to={q.to} date={q.date} onPick={onDate} />
        <div className="qfilters">
          <span className="qfilters-label">Quick filters</span>
          <div className="qfilters-list">
            {FILTERS.map(([k, label]) => <Toggle key={k} on={Boolean(on[k])} label={label} onChange={(v) => setOn({ ...on, [k]: v })} />)}
          </div>
        </div>
      </div>

      <div className="fc-banner">
        <CheckCircle size={26} />
        <div><b>Free cancellation</b><span>Cancel any confirmed ticket from My bookings; your seat goes straight back on sale.</span></div>
      </div>

      {loading && <div className="tcard"><Skeleton rows={4} height={20} /></div>}
      {!loading && count > 0 && shown.length === 0 && <div className="tcard"><EmptyState>No bus matches these filters. Switch a filter off to see more.</EmptyState></div>}
      {!loading && count === 0 && <div className="tcard"><EmptyState>No buses between these stops on this day. Pick another day above. Sample trips run on 20 Nov 2026.</EmptyState></div>}
      {!loading && shown.map((t) => <TripCard key={`${q.date}-${t.trip_id}`} trip={t} fromName={fromName} toName={toName} onOpen={onOpen} />)}
    </section>
  );
}
