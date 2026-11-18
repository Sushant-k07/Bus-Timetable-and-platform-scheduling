// Search.jsx: find trips from one stop to a later stop on a date
// (GET /api/routes?from&to&date). Full trips are shown so the passenger can
// see the next bus with seats.

import { useEffect, useState } from 'react';
import { get } from '../../lib/api.js';
import { delayText, fmtTime, todayISO } from '../../lib/format.js';
import { Badge, Field, Message, errorText } from '../../components/ui.jsx';

// Search: the form and the result list. onOpen(trip_id) opens a trip.
export default function Search({ onOpen }) {
  const [stops, setStops] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    get('/api/stops').then(setStops).catch(setError);
  }, []);

  // search: asks the API and shows the trips.
  async function search(e) {
    e.preventDefault();
    setError(null);
    try {
      setResults(await get(`/api/routes?from=${from}&to=${to}&date=${date}`));
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="stack">
      <form className="card row" onSubmit={search} style={{ alignItems: 'end' }}>
        <Field label="From">
          <select value={from} onChange={(e) => setFrom(e.target.value)} required>
            <option value="">Choose stop</option>
            {stops.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="To">
          <select value={to} onChange={(e) => setTo(e.target.value)} required>
            <option value="">Choose stop</option>
            {stops.filter((s) => String(s.stop_id) !== from).map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <button className="btn primary">Search</button>
      </form>
      <Message kind="error">{errorText(error)}</Message>
      {results && results.length === 0 && (
        <Message>No trips between these stops on that day. (Sample trips run on 20 Nov 2026.)</Message>
      )}
      {results && results.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr><th>Departs</th><th>Arrives</th><th>Route</th><th>Status</th><th>Seats</th><th>Fare</th><th /></tr>
            </thead>
            <tbody>
              {results.map((t) => (
                <tr key={t.trip_id}>
                  <td><b>{fmtTime(t.dep)}</b></td>
                  <td>{fmtTime(t.arr)}</td>
                  <td>{t.route_name}</td>
                  <td><Badge status={t.status} /> <span className="small muted">{delayText(t.delay_min)}</span></td>
                  <td>
                    {t.available_seats > 0 ? `${t.available_seats} free` : (
                      <span className="muted">
                        Full · {t.next_available
                          ? <>next with seats <button className="link" onClick={() => onOpen(t.next_available.trip_id)}>{fmtTime(t.next_available.dep)}</button></>
                          : 'no later bus with seats on this day'}
                      </span>
                    )}
                  </td>
                  <td>₹{Number(t.fare).toFixed(0)}</td>
                  <td><button className="btn primary" disabled={t.available_seats === 0} onClick={() => onOpen(t.trip_id)}>Choose seat</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
