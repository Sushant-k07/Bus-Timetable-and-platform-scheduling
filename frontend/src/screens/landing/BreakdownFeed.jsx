// BreakdownFeed.jsx: an animated "what happens in a breakdown" log. Lines
// appear one by one once the panel scrolls into view, like a live console;
// Replay runs it again. The lines match what the engine demos really print
// (npm run demo:e1 / demo:e3 / demo:e4).

import { useEffect, useState } from 'react';
import { reducedMotion, useInView } from './hooks.js';

const LINES = [
  ['CONDUCTOR', 'cond', 'Trip 1 · "Bus breakdown" reported near Unkal Lake'],
  ['E3', 'e3', 'Feedback queued in order · disruption event #1 opened'],
  ['OPERATOR', 'op', 'Red alert on the dashboard · Approve rescheduling'],
  ['E3', 'e3', 'EDF queue: most urgent first (next departure 08:00)'],
  ['E1', 'e1', 'Min-heap candidates: KA-25-F-1004 cost 0 · KA-25-F-1003 cost 60'],
  ['E1', 'e1', 'Greedy pick: trips 1, 2, 5 get free buses · 0 min late · driver stays'],
  ['E2', 'e2', 'commit_schedule: COMMITTED in one transaction'],
  ['PASSENGER', 'pax', '"schedule.changed" pushed live · 39 ms after approval'],
];

// BreakdownFeed: the console panel.
export default function BreakdownFeed() {
  const [ref, seen] = useInView(0.4);
  const [shown, setShown] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!seen) return undefined;
    if (reducedMotion()) { setShown(LINES.length); return undefined; }
    setShown(0);
    const timers = LINES.map((_, i) => setTimeout(() => setShown(i + 1), 450 + i * 650));
    return () => timers.forEach(clearTimeout);
  }, [seen, run]);

  return (
    <div className="feed" ref={ref}>
      <div className="feed-bar">
        <span className="feed-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="mono">live · disruption #1</span>
        <button type="button" className="feed-replay" onClick={() => setRun((r) => r + 1)}>Replay</button>
      </div>
      <ol className="feed-lines" aria-live="polite">
        {LINES.slice(0, shown).map(([who, cls, text], i) => (
          <li key={`${run}-${i}`} className="feed-line">
            <span className="mono feed-time">08:11:{String(4 + i * 3).padStart(2, '0')}</span>
            <span className={`feed-who who-${cls}`}>{who}</span>
            <span>{text}</span>
          </li>
        ))}
        {shown < LINES.length && <li className="feed-caret" aria-hidden="true"><span className="caret" /></li>}
      </ol>
      {shown === LINES.length && <p className="feed-done">Resolved: 3 trips moved, nothing else touched.</p>}
    </div>
  );
}
