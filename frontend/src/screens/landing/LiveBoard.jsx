// LiveBoard.jsx: a real departure board on the home page. Uses the public
// endpoints GET /api/stops and GET /api/routes, so anyone can try a search
// before logging in. Rows flip in one after another when results arrive.

import { useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { duration, fmtTime, money, todayISO } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import Chip from '../../components/Chip.jsx';


// LiveBoard: onBook() is called when someone wants to book (goes to login).
export default function LiveBoard({ onBook }) {
  const [stops, setStops] = useState([]);
  const [q, setQ] = useState({ from: '1', to: '5', date: todayISO() });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // search: asks the backend and shows the departures.
  async function search(e) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setRows(await get(`/api/routes?from=${q.from}&to=${q.to}&date=${q.date}`));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { get('/api/stops').then(setStops).catch(setError); }, []);
  useEffect(() => { search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value });
  const options = stops.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>);

  return (
    <div className="lb">
      <form className="lb-form" onSubmit={search}>
        <label><span className="eyebrow">From</span><select value={q.from} onChange={set('from')}>{options}</select></label>
        <label><span className="eyebrow">To</span><select value={q.to} onChange={set('to')}>{options}</select></label>
        <label><span className="eyebrow">Date</span><input type="date" value={q.date} onChange={set('date')} /></label>
        <button type="submit" className="pill pill-white" disabled={busy}>{busy ? 'Searching…' : 'Show departures'}</button>
      </form>
      {error && <p className="lb-error" role="alert">{errorText(error)}</p>}
      <div className="lb-board" role="table" aria-label="Departures">
        <div className="lb-row lb-head" role="row">
          <span role="columnheader">Departs</span><span role="columnheader">Route</span><span role="columnheader" className="lb-hide">Arrives</span>
          <span role="columnheader">Status</span><span role="columnheader">Seats</span><span role="columnheader" className="lb-hide">Fare</span>
        </div>
        {rows?.length === 0 && <p className="lb-empty">No buses between these stops on that day. Sample trips run every day for a week from the last database reset.</p>}
        {rows?.map((t, i) => (
          <button type="button" key={`${q.date}-${t.trip_id}`} className="lb-row lb-trip" role="row" style={{ animationDelay: `${i * 90}ms` }}
            onClick={onBook} aria-label={`Book the ${fmtTime(t.dep)} ${t.route_name}`}>
            <span className="lb-time mono">{fmtTime(t.dep)}</span>
            <span className="lb-route">{t.route_name}<small>{duration(t.dep, t.arr)}</small></span>
            <span className="lb-hide mono">{fmtTime(t.arr)}</span>
            <span><Chip status={t.status} delay={t.delay_min} /></span>
            <span className="mono">{t.available_seats}<small>/{t.capacity}</small></span>
            <span className="lb-hide">{money(t.fare)}</span>
          </button>
        ))}
      </div>
      <p className="lb-note">Live data from the project's backend. Click a departure to log in and book.</p>
    </div>
  );
}
