// SearchBar.jsx: the passenger's booking bar, in the style of a train-ticket
// search: heading, then one joined bar with From | swap | To | Departure date
// and a big SEARCH button. Each segment is one large click target; the date
// shows as "Fri, 20 Nov" and opens the browser's date picker.

import { Bus, Calendar, Swap } from '../../components/icons/index.jsx';
import { todayISO } from '../../lib/format.js';

const dayLabel = (iso) => (iso
  ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${iso}T12:00:00+05:30`))
  : 'Choose a date');

// SearchBar: stops = [{ stop_id, name }]; q = { from, to, date };
// setQ(newQ); onSubmit(event); loading = search running.
export default function SearchBar({ stops, q, setQ, onSubmit, loading }) {
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value });
  const swap = () => setQ({ ...q, from: q.to, to: q.from });
  const options = (skip) => stops.filter((s) => String(s.stop_id) !== skip)
    .map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>);

  return (
    <div className="sbar-wrap">
      <h1 className="sbar-title">Bus Ticket Booking</h1>
      <p className="sbar-sub">Hubballi – Dharwad city services · book a seat in seconds</p>
      <form className="sbar" onSubmit={onSubmit}>
        <label className="sbar-seg">
          <Bus size={30} className="sbar-icon" />
          <span className="sbar-text"><small>From</small>
            <select value={q.from} onChange={set('from')} required aria-label="From stop">
              <option value="">Choose a stop</option>{options(q.to)}
            </select>
          </span>
        </label>
        <button type="button" className="sbar-swap" onClick={swap} aria-label="Swap From and To" title="Swap From and To"><Swap size={18} /></button>
        <label className="sbar-seg">
          <Bus size={30} className="sbar-icon" />
          <span className="sbar-text"><small>To</small>
            <select value={q.to} onChange={set('to')} required aria-label="To stop">
              <option value="">Choose a stop</option>{options(q.from)}
            </select>
          </span>
        </label>
        <label className="sbar-seg sbar-date" onClick={(e) => { const i = e.currentTarget.querySelector('input'); try { i.showPicker?.(); } catch { /* older browsers: native focus */ } }}>
          <Calendar size={30} className="sbar-icon" />
          <span className="sbar-text"><small>Departure Date</small><b>{dayLabel(q.date)}</b></span>
          <input type="date" min={todayISO()} value={q.date} onChange={set('date')} required aria-label="Departure date" />
        </label>
        <button type="submit" className="sbar-go" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
      </form>
    </div>
  );
}
