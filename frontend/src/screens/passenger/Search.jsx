// Search.jsx: find trips from one stop to a later stop on a date
// (GET /api/routes?from&to&date). The booking bar sits on top; results show
// as a ticket-style list with a week date strip, quick filters and one card
// per bus (TripResults). A full bus points to the next one with seats (FR-08).

import { useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { todayISO } from '../../lib/format.js';
import { errorText } from '../../lib/errors.js';
import Card from '../../components/Card.jsx';
import { EmptyState, Notice } from '../../components/Feedback.jsx';
import SearchBar from './SearchBar.jsx';
import TripResults from './TripResults.jsx';
import './passenger.css';
import './results.css';

// Search: onOpen({ trip_id, fare }) opens a trip; saved / onSaved keep the
// last search when the passenger comes back from a trip page.
export default function Search({ onOpen, saved, onSaved }) {
  const [stops, setStops] = useState([]);
  const [q, setQ] = useState(saved?.q ?? { from: '', to: '', date: todayISO() });
  const [shownQ, setShownQ] = useState(saved?.q ?? null); // the search the results belong to
  const [results, setResults] = useState(saved?.results ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { get('/api/stops').then(setStops).catch(setError); }, []);

  // run: asks the API for one journey + day; keeps it for the Back button.
  async function run(next) {
    setError(null);
    setLoading(true);
    setShownQ(next);
    try {
      const r = await get(`/api/routes?from=${next.from}&to=${next.to}&date=${next.date}`);
      setResults(r);
      onSaved({ q: next, results: r });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  // pickDay: a day chosen in the date strip searches that day.
  function pickDay(date) {
    const next = { ...shownQ, date };
    setQ({ ...q, date });
    run(next);
  }

  const name = (id) => stops.find((s) => String(s.stop_id) === String(id))?.name ?? '';
  return (
    <div className="stack">
      <SearchBar stops={stops} q={q} setQ={setQ} onSubmit={(e) => { e.preventDefault(); run(q); }} loading={loading} />
      <Notice kind="error">{errorText(error)}</Notice>
      {shownQ ? (
        <TripResults q={shownQ} fromName={name(shownQ.from)} toName={name(shownQ.to)} results={results} loading={loading} onDate={pickDay} onOpen={onOpen} />
      ) : (
        <Card><EmptyState>Choose where you are travelling from and to. Sample trips run on 20 Nov 2026.</EmptyState></Card>
      )}
    </div>
  );
}
