// Login.jsx: log-in card that opens over the home page (D27). Layout in the
// style of a travel-app login: account-type switch (Passenger | Staff), one
// field at a time with a Continue button that stays grey until the field is
// valid, then the password step; round one-tap sample accounts below.
// Email + password only (D18): there is no SMS / Google login in the backend.

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { errorText } from '../lib/errors.js';
import { Close, Database, Ticket, User } from '../components/icons/index.jsx';
import './Login.css';

const SAMPLES = [
  ['anil@example.com', 'Passenger', User],
  ['conductor1@bus.local', 'Conductor', Ticket],
  ['operator@bus.local', 'Control room', Database],
];
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// Login: initialEmail pre-fills an account chosen on the home page (it goes
// straight to the password step); onBack closes the card.
export default function Login({ initialEmail = '', onBack }) {
  const { login, register } = useAuth();
  const [tab, setTab] = useState(initialEmail.endsWith('@bus.local') ? 'staff' : 'passenger');
  const [mode, setMode] = useState('login'); // login | register (passengers only)
  const [step, setStep] = useState(initialEmail ? 'password' : 'email');
  const [form, setForm] = useState({ name: '', email: initialEmail, password: initialEmail ? 'password123' : '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const field = useRef(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { field.current?.focus(); }, [step, tab, mode]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onBack?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);

  // go: runs a login/register call with busy + error handling.
  async function go(fn) {
    setBusy(true); setError(null);
    try { await fn(); } catch (err) { setError(err); setBusy(false); }
  }

  // submit: Continue on the email step, Log in / Create account otherwise.
  function submit(e) {
    e.preventDefault();
    if (mode === 'register') return go(() => register(form.name.trim(), form.email.trim(), form.password));
    if (step === 'email') { setError(null); return setStep('password'); }
    return go(() => login(form.email.trim(), form.password));
  }

  const switchTab = (t) => { setTab(t); setMode('login'); setStep('email'); setError(null); };
  const ready = mode === 'register'
    ? form.name.trim() && looksLikeEmail(form.email) && form.password.length >= 8
    : step === 'email' ? looksLikeEmail(form.email) : form.password.length > 0;
  const action = mode === 'register' ? 'Create account' : step === 'email' ? 'Continue' : 'Log in';

  return (
    <div className="auth-overlay" onMouseDown={(e) => e.target === e.currentTarget && onBack?.()}>
      <div className="auth-card" role="dialog" aria-modal="true" aria-label="Log in">
        {onBack && <button type="button" className="auth-close" aria-label="Close" onClick={onBack}><Close size={20} /></button>}
        <div className="auth-switch" role="tablist" aria-label="Account type">
          {[['passenger', 'Passenger'], ['staff', 'Staff']].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => switchTab(k)}>{label}</button>
          ))}
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode === 'register' && (
            <label className="auth-field"><span>Full name</span><input ref={field} value={form.name} onChange={set('name')} autoComplete="name" /></label>
          )}
          {(step === 'email' || mode === 'register') ? (
            <label className="auth-field"><span>{tab === 'staff' ? 'Work email' : 'Email address'}</span>
              <span className="auth-input"><span className="auth-prefix" aria-hidden="true">@</span>
                <input ref={mode === 'register' ? undefined : field} type="email" value={form.email} onChange={set('email')} placeholder="Enter email address" autoComplete="username" /></span>
            </label>
          ) : (
            <p className="auth-who">{form.email}<button type="button" onClick={() => { setStep('email'); setError(null); }}>Change</button></p>
          )}
          {(step === 'password' || mode === 'register') && (
            <label className="auth-field"><span>Password</span>
              <span className="auth-input"><input ref={mode === 'register' ? undefined : field} type={show ? 'text' : 'password'} value={form.password} onChange={set('password')}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
                <button type="button" className="auth-show" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button></span>
            </label>
          )}
          {error && <p className="auth-error" role="alert">{errorText(error)}</p>}
          <button type="submit" className="auth-go" disabled={!ready || busy}>{busy ? 'Please wait…' : action}</button>
          {tab === 'passenger' && (
            <button type="button" className="auth-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setStep('email'); setError(null); }}>
              {mode === 'login' ? 'New passenger? Create an account' : 'Already have an account? Log in'}
            </button>
          )}
          {tab === 'staff' && <p className="auth-hint">Staff accounts are created by the control room.</p>}
        </form>

        <div className="auth-or"><span>Or try a sample account</span></div>
        <div className="auth-round">
          {SAMPLES.map(([email, label, Icon]) => (
            <button key={email} type="button" className="auth-circle" title={`Log in as the sample ${label.toLowerCase()}`} aria-label={`Log in as the sample ${label.toLowerCase()}`}
              disabled={busy} onClick={() => go(() => login(email, 'password123'))}>
              <Icon size={22} /><span>{label}</span>
            </button>
          ))}
        </div>
        <p className="auth-foot">By proceeding, you agree to use the sample accounts for testing only. Password for every sample account: <b>password123</b>. Sample trips run on <b>20 Nov 2026</b>.</p>
      </div>
    </div>
  );
}
