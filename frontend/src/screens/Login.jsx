// Login.jsx: log-in card that opens over the home page (D27). Demo build:
// pick Passenger, Conductor or Operator on the switch and press Continue to
// enter with that role's sample account (seed data, password password123).
// The backend login itself is unchanged (email + password, JWT, D18).

import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { errorText } from '../lib/errors.js';
import { Close, Database, Ticket, User } from '../components/icons/index.jsx';
import './Login.css';

const ROLES = [
  { key: 'passenger', label: 'Passenger', email: 'anil@example.com', name: 'Anil Desai', icon: User,
    what: 'Search trips, pick a seat on the bus map and follow your bus live.' },
  { key: 'conductor', label: 'Conductor', email: 'conductor1@bus.local', name: 'Ravi Patil', icon: Ticket,
    what: 'Check in at stops, sell on-spot tickets and report problems, even offline.' },
  { key: 'operator', label: 'Operator', email: 'operator@bus.local', name: 'Control Room Operator', icon: Database,
    what: 'Live dashboard, approve rescheduling, manage the timetable and master data.' },
];

// Login: initialEmail (from a home-page role card) picks the starting tab;
// onBack closes the card.
export default function Login({ initialEmail = '', onBack }) {
  const { login } = useAuth();
  const [role, setRole] = useState(ROLES.find((r) => r.email === initialEmail)?.key ?? 'passenger');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const current = ROLES.find((r) => r.key === role);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onBack?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);

  // enter: logs in with the chosen role's sample account.
  async function enter(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(current.email, 'password123');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="auth-overlay" onMouseDown={(e) => e.target === e.currentTarget && onBack?.()}>
      <form className="auth-card" role="dialog" aria-modal="true" aria-label="Log in" onSubmit={enter}>
        {onBack && <button type="button" className="auth-close" aria-label="Close" onClick={onBack}><Close size={20} /></button>}
        <div className="auth-switch auth-switch-3" role="tablist" aria-label="Log in as">
          {ROLES.map((r) => (
            <button key={r.key} type="button" role="tab" aria-selected={role === r.key} className={role === r.key ? 'is-on' : ''}
              onClick={() => { setRole(r.key); setError(null); }}>{r.label}</button>
          ))}
        </div>

        <div className="auth-role" role="tabpanel" aria-label={current.label}>
          <span className="auth-role-icon" aria-hidden="true"><current.icon size={28} /></span>
          <div>
            <p className="auth-role-name">{current.name}</p>
            <p className="auth-role-mail">{current.email}</p>
          </div>
        </div>
        <p className="auth-role-what">{current.what}</p>

        {error && <p className="auth-error" role="alert">{errorText(error)}</p>}
        <button type="submit" className="auth-go" disabled={busy} autoFocus>{busy ? 'Please wait…' : `Continue as ${current.label}`}</button>

        <p className="auth-foot">Sample account for testing. Sample trips run on <b>20 Nov 2026</b>.</p>
      </form>
    </div>
  );
}
