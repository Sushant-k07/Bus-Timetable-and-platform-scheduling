// App.jsx: Phase 1 placeholder screen.
// Shows whether the backend and database are reachable. The real
// Passenger / Conductor / Operator screens replace this in Phase 6.

import { useEffect, useState } from 'react';

// App: loads /api/health once when the page opens and displays the result.
export default function App() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then(setHealth)
      .catch(() => setError('Backend not reachable. Is "npm start" running in backend/?'));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>Constraint Based Bus Timetable Scheduling</h1>
      <p>Team 3, KLE Tech. Phase 1 skeleton.</p>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {health && (
        <ul>
          <li>Backend: {health.status}</li>
          <li>Database: {health.database}</li>
        </ul>
      )}
    </main>
  );
}
