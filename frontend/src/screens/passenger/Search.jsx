// Search.jsx: find trips from one stop to a later stop on a date
// (GET /api/routes?from&to&date), shown as a departure board. A full trip
// points to the next bus with seats (FR-08), or says there is none.

import { useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { duration, fmtTime, money, todayISO } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import Table from '../../components/Table.jsx';
import { EmptyState, Field, Notice } from '../../components/Feedback.jsx';
import { Arrow, Search as SearchIcon } from '../../components/icons/index.jsx';
import './passenger.css';

// Search: onOpen({ trip_id, fare }) opens a trip; saved / onSaved keep the
// last search when the passenger comes back from a trip page.
export default function Search({ onOpen, saved, onSaved }) {
  const [stops, setStops] = useState([]);
  const [q, setQ] = useState(saved?.q ?? { from: '', to: '', date: todayISO() });
  const [results, setResults] = useState(saved?.results ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { get('/api/stops').then(setStops).catch(setError); }, []);
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value });

  // search: asks the API; keeps the result for the Back button.
  async function search(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const r = await get(`/api/routes?from=${q.from}&to=${q.to}&date=${q.date}`);
      setResults(r);
      onSaved({ q, results: r });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  const columns = [
    { key: 'dep', label: 'Departs', mono: true, render: (t) => fmtTime(t.dep), width: 96 },
    {
      key: 'route', label: 'Route', render: (t) => (
        <div>
          <div className="strong">{t.route_name}</div>
          <div className="muted small num">arrives {fmtTime(t.arr)} · {duration(t.dep, t.arr)}</div>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (t) => <Chip status={t.status} delay={t.delay_min} /> },
    { key: 'seats', label: 'Seats left', align: 'right', render: (t) => <SeatsCell trip={t} onOpen={onOpen} /> },
    { key: 'fare', label: 'Fare', align: 'right', hideSm: true, render: (t) => <span className="strong num">{money(t.fare)}</span> },
    {
      key: 'go', label: <span className="sr-only">Choose</span>, align: 'right', render: (t) => (
        <Button variant="primary" icon={Arrow} label={`Choose seats on the ${fmtTime(t.dep)} ${t.route_name}`}
          disabled={t.available_seats === 0} onClick={() => onOpen({ trip_id: t.trip_id, fare: t.fare })} />
      ),
    },
  ];

  const from = stops.find((s) => String(s.stop_id) === q.from)?.name;
  const to = stops.find((s) => String(s.stop_id) === q.to)?.name;
  return (
    <div className="stack">
      <form className="card search-form" onSubmit={search}>
        <Field label="From"><select value={q.from} onChange={set('from')} required><option value="">Choose a stop</option>{stops.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}</select></Field>
        <Field label="To"><select value={q.to} onChange={set('to')} required><option value="">Choose a stop</option>{stops.filter((s) => String(s.stop_id) !== q.from).map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}</select></Field>
        <Field label="Date"><input type="date" value={q.date} onChange={set('date')} required /></Field>
        <Button type="submit" variant="primary" icon={SearchIcon} disabled={loading}>Search</Button>
      </form>
      <Notice kind="error">{errorText(error)}</Notice>
      {results === null && !loading ? (
        <Card><EmptyState>Choose where you are travelling from and to. Sample trips run on 20 Nov 2026.</EmptyState></Card>
      ) : (
        <Card flush title={from && to && results ? `${from} to ${to}` : 'Departures'} subtitle={results ? `${results.length} departures` : undefined}>
          <Table board stack className="search-board" columns={columns} rows={results ?? []} rowKey={(t) => t.trip_id} loading={loading} caption="Departures"
            empty="No buses between these stops on that day. Try another date." />
        </Card>
      )}
    </div>
  );
}

// SeatsCell: seats left, or "Full" with a link to the next bus with seats.
function SeatsCell({ trip, onOpen }) {
  if (trip.available_seats > 0) return <span className="num strong">{trip.available_seats}<span className="muted"> / {trip.capacity}</span></span>;
  return (
    <span className="full-cell">
      <span className="strong">Full</span>
      {trip.next_available
        ? <button type="button" className="link-btn num" onClick={() => onOpen({ trip_id: trip.next_available.trip_id, fare: trip.fare })}>Next with seats {fmtTime(trip.next_available.dep)}</button>
        : <span className="muted small">No later bus with seats today</span>}
    </span>
  );
}
