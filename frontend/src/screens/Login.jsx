// Login.jsx: log-in card that opens over the home page (D27).
// Top: the normal form (email + password, Log in; passengers can create an
// account). Bottom: a Passenger | Conductor | Operator switch with
// "Continue as <role>" for one-tap entry with that role's sample account.

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { errorText } from '../lib/errors.js';
import { Close, Database, Ticket, User } from '../components/icons/index.jsx';
import './Login.css';

const ROLES = [
  { key: 'passenger', label: 'Passenger', email: 'anil@example.com', name: 'Anil Desai', icon: User },
  { key: 'conductor', label: 'Conductor', email: 'conductor1@bus.local', name: 'Ravi Patil', icon: Ticket },
  { key: 'operator', label: 'Operator', email: 'operator@bus.local', name: 'Control Room Operator', icon: Database },
];

// Login: initialEmail (from a home-page role card) picks the sample tab;
// onBack closes the card.
export default function Login({ initialEmail = '', onBack }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login'); // login | register
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [role, setRole] = useState(ROLES.find((r) => r.email === initialEmail)?.key ?? 'passenger');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const first = useRef(null);
  const sample = ROLES.find((r) => r.key === role);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { first.current?.focus(); }, [mode]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onBack?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);

  // go: one login / register call with busy state and error message.
  async function go(fn) {
    setBusy(true); setError(null);
    try { await fn(); } catch (err) { setError(err); setBusy(false); }
  }

  // submit: the form at the top (log in, or create a passenger account).
  function submit(e) {
    e.preventDefault();
    if (mode === 'register') go(() => register(form.name.trim(), form.email.trim(), form.password));
    else go(() => login(form.email.trim(), form.password));
  }

  const ready = form.email.trim() && form.password && (mode === 'login' || (form.name.trim() && form.password.length >= 8));
  return (
    <div className="auth-overlay" onMouseDown={(e) => e.target === e.currentTarget && onBack?.()}>
      <div className="auth-card" role="dialog" aria-modal="true" aria-label="Log in">
        {onBack && <button type="button" className="auth-close" aria-label="Close" onClick={onBack}><Close size={20} /></button>}
        <h1 className="auth-title">{mode === 'login' ? 'Log in' : 'Create a passenger account'}</h1>
        <p className="auth-sub">{mode === 'login' ? 'Passengers, conductors and the control room use the same login.' : 'Book seats and follow your bus live.'}</p>

        <form className="auth-form" onSubmit={submit}>
          {mode === 'register' && (
            <label className="auth-field"><span>Full name</span><input ref={first} value={form.name} onChange={set('name')} autoComplete="name" /></label>
          )}
          <label className="auth-field"><span>Email</span>
            <input ref={mode === 'login' ? first : undefined} type="email" value={form.email} onChange={set('email')} placeholder="Enter email address" autoComplete="username" />
          </label>
          <label className="auth-field"><span>Password</span>
            <input type="password" value={form.password} onChange={set('password')} placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
          {error && <p className="auth-error" role="alert">{errorText(error)}</p>}
          <button type="submit" className="auth-go" disabled={!ready || busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</button>
          <button type="button" className="auth-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
            {mode === 'login' ? 'New passenger? Create an account' : 'Already have an account? Log in'}
          </button>
        </form>

        <div className="auth-or"><span>or use a sample account</span></div>
        <div className="auth-switch auth-switch-3" role="tablist" aria-label="Sample account">
          {ROLES.map((r) => (
            <button key={r.key} type="button" role="tab" aria-selected={role === r.key} className={role === r.key ? 'is-on' : ''}
              onClick={() => { setRole(r.key); setError(null); }}>{r.label}</button>
          ))}
        </div>
        <button type="button" className="auth-go auth-sample" disabled={busy} onClick={() => go(() => login(sample.email, 'password123'))}>
          <sample.icon size={20} />{`Continue as ${sample.label}`}
        </button>
        <p className="auth-foot">Sample {sample.label.toLowerCase()}: {sample.name} ({sample.email}), password <b>password123</b>. Sample trips run on <b>20 Nov 2026</b>.</p>
      </div>
    </div>
  );
}
