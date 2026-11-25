// Engines.jsx: the four engines as cards you can open, and the animated
// numbers strip. Numbers come from the project's own test runs and demos.

import { useState } from 'react';
import { useCountUp, useInView } from './hooks.js';

const ENGINES = [
  ['E1', 'Scheduling', 'Siddalingesh Halyal', 'Hash maps + interval overlap · filter + min-heap + greedy · BFS delay propagation · graph colouring',
    'Finds conflicts, picks the cheapest free bus after a breakdown, pushes delays only to dependent trips and moves clashing trips to a free platform.', 30, 'npm run demo:e1'],
  ['E2', 'Data integrity', 'Sushant Kulkarni', '14 tables · ACID transactions · triggers · partial unique index · row locks',
    'Owns every stored row. One booking per seat even under 20 simultaneous requests; a schedule change commits completely or not at all.', 32, 'npm run demo:e2'],
  ['E3', 'Concurrency', 'Satvik TM', 'Keyed mutex · EDF priority queue · bounded producer-consumer · stale-update filter',
    'Lets one request at a time touch a seat, handles the most urgent disruption first and drops old check-ins resent by a phone.', 42, 'npm run demo:e3'],
  ['E4', 'Web & real time', 'Goutham R', 'REST API · JWT roles · State pattern · Observer + WebSocket · offline outbox',
    'The three screens, login and role checks, trip states and live updates in well under 2 seconds, with a 10 s polling fallback.', 38, 'npm run demo:e4'],
];

// EngineCards: one card per engine; clicking opens its details.
export function EngineCards() {
  const [open, setOpen] = useState('E1');
  return (
    <div className="engines">
      {ENGINES.map(([id, name, owner, algo, what, tests, demo]) => {
        const on = open === id;
        return (
          <article key={id} className={`engine reveal ${on ? 'is-open' : ''}`}>
            <button type="button" className="engine-head" aria-expanded={on} onClick={() => setOpen(on ? null : id)}>
              <span className="engine-id mono">{id}</span>
              <span className="engine-name">{name}</span>
              <span className="engine-plus" aria-hidden="true">{on ? '−' : '+'}</span>
            </button>
            <p className="engine-algo mono">{algo}</p>
            {on && (
              <div className="engine-body">
                <p>{what}</p>
                <dl>
                  <div><dt>Owner</dt><dd>{owner}</dd></div>
                  <div><dt>Tests</dt><dd className="mono">{tests} passing</dd></div>
                  <div><dt>See it</dt><dd className="mono">{demo}</dd></div>
                </dl>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

// Stat: one counting number.
function Stat({ value, suffix = '', label, start }) {
  const n = useCountUp(value, start);
  return <div className="stat"><b className="mono">{n}{suffix}</b><span>{label}</span></div>;
}

// StatsStrip: the numbers row; counts up when scrolled into view.
export function StatsStrip() {
  const [ref, seen] = useInView(0.4);
  return (
    <div className="stats-strip" ref={ref}>
      <Stat value={177} label="automated tests passing" start={seen} />
      <Stat value={39} suffix=" ms" label="from approval to the passenger's screen" start={seen} />
      <Stat value={50} label="simultaneous bookings, exactly 1 wins" start={seen} />
      <Stat value={0} label="bus, driver or platform overlaps" start={seen} />
    </div>
  );
}
