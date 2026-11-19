// PlatformTimeline.jsx: Gantt-style strip per platform. Each bar is the
// window a trip holds its platform (15 min before departure until
// departure, D4). Overlapping windows are outlined in red and labelled
// "conflict" in text, never by colour alone.
import { Alert } from './icons/index.jsx';
import { EmptyState } from './Feedback.jsx';
import { hourTicks, platformWindows } from './platformWindows.js';
import { fmtTime } from '../lib/format.js';
import './PlatformTimeline.css';

// PlatformTimeline: trips = the dashboard's trips of the day.
export default function PlatformTimeline({ trips }) {
  const { platforms, start, end } = platformWindows(trips);
  if (!platforms.length) return <EmptyState>No platform assignments on this day.</EmptyState>;
  const pct = (t) => `${((t - start) / (end - start)) * 100}%`;
  const conflicts = platforms.flatMap((p) => p.items).filter((x) => x.conflict).length;
  return (
    <div className="ptl">
      {conflicts > 0 && <p className="ptl-warn"><Alert size={16} /> {conflicts} trips share a platform within 15 minutes.</p>}
      <div className="ptl-scroll">
        <div className="ptl-grid">
          <div className="ptl-axis" aria-hidden="true">
            <span className="ptl-label" />
            <div className="ptl-track">
              {hourTicks(start, end).map((t) => <span key={t} className="ptl-tick num" style={{ left: pct(t) }}>{fmtTime(t)}</span>)}
            </div>
          </div>
          {platforms.map((p) => (
            <div key={p.code} className="ptl-row">
              <span className="ptl-label"><span className="platform">{p.code}</span></span>
              <ul className="ptl-track" aria-label={`Platform ${p.code}`}>
                {hourTicks(start, end).map((t) => <li key={t} className="ptl-gridline" style={{ left: pct(t) }} aria-hidden="true" />)}
                {p.items.map((x) => {
                  const text = `Trip ${x.trip_id}, ${x.route_name ?? ''}, platform ${p.code} ${fmtTime(x.start)} to ${fmtTime(x.end)}${x.conflict ? ', conflict' : ''}`;
                  return (
                    <li key={x.trip_id} className={`ptl-bar ${x.conflict ? 'is-conflict' : ''}`} tabIndex={0} title={text} aria-label={text}
                      style={{ left: pct(x.start), width: `calc(${pct(x.end)} - ${pct(x.start)})` }}>
                      {x.conflict && <Alert size={12} />}{x.trip_id}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
