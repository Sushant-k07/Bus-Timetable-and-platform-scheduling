// DateStrip.jsx: a week of days around the chosen date, each with how full
// that day is for this journey (one GET /api/routes per day): Available,
// Few seats, Full or No buses. Picking a day searches it; the calendar
// button opens the date picker for any other day.

import { useEffect, useRef, useState } from 'react';
import { get } from '../../api/client.js';
import { Calendar } from '../../components/icons/index.jsx';

// addDays: 'YYYY-MM-DD' + n days (calendar arithmetic in UTC, no time zone shift).
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const label = (iso, opts) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts }).format(new Date(`${iso}T00:00:00Z`));

// dayStatus: availability words for one day's search result.
export function dayStatus(trips) {
  if (!trips) return { key: 'wait', text: '…' };
  if (trips.length === 0) return { key: 'none', text: 'No buses' };
  const free = trips.reduce((a, t) => a + t.available_seats, 0);
  const cap = trips.reduce((a, t) => a + t.capacity, 0) || 1;
  if (free === 0) return { key: 'full', text: 'Full' };
  return free / cap < 0.25 ? { key: 'few', text: 'Few seats' } : { key: 'ok', text: 'Available' };
}

// DateStrip: from / to = stop ids; date = chosen day; onPick(isoDate).
export default function DateStrip({ from, to, date, onPick }) {
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => addDays(date, n));
  const [found, setFound] = useState({});
  const picker = useRef(null);

  useEffect(() => {
    let alive = true;
    setFound({});
    days.forEach((d) => get(`/api/routes?from=${from}&to=${to}&date=${d}`)
      .then((r) => alive && setFound((f) => ({ ...f, [d]: r })))
      .catch(() => alive && setFound((f) => ({ ...f, [d]: [] }))));
    return () => { alive = false; };
  }, [from, to, date]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="dstrip">
      <span className="dstrip-month" aria-hidden="true">{label(date, { month: 'short' })}</span>
      <div className="dstrip-days" role="tablist" aria-label="Choose a travel day">
        {days.map((d) => {
          const st = dayStatus(found[d]);
          return (
            <button key={d} type="button" role="tab" aria-selected={d === date} className={`dstrip-day ${d === date ? 'is-on' : ''}`} onClick={() => onPick(d)}
              aria-label={`${label(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${st.text}`}>
              <span className="dstrip-name">{label(d, { weekday: 'short' })}, {label(d, { day: 'numeric' })}</span>
              <span className={`dstrip-st st-${st.key}`}>{st.text}</span>
            </button>
          );
        })}
      </div>
      <label className="dstrip-cal" title="Pick another date">
        <Calendar size={22} /><span className="sr-only">Pick another date</span>
        <input ref={picker} type="date" value={date} onChange={(e) => e.target.value && onPick(e.target.value)}
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* native focus */ } }} />
      </label>
    </div>
  );
}
