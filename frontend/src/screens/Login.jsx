// Login.jsx: log in (all roles) or create a passenger account. The sample
// accounts from db/seed are offered as one-click helpers (development only).

import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { errorText } from '../lib/errors.js';
import Button from '../components/Button.jsx';
import { Field, Notice } from '../components/Feedback.jsx';
import { Bus } from '../components/icons/index.jsx';
import './Login.css';

const SAMPLES = [
  ['anil@example.com', 'Passenger'],
  ['conductor1@bus.local', 'Conductor'],
  ['operator@bus.local', 'Operator'],
];

// Login: the form; on success the app switches to the role's screen.
// initialEmail pre-fills a sample account chosen on the home page; onBack
// returns to the home page.
export default function Login({ initialEmail = '', onBack }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: initialEmail, password: initialEmail ? 'password123' : '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // submit: calls login or register.
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      {onBack && <button type="button" className="login-back" onClick={onBack}>← Back to home</button>}
      <div className="login-brand">
        <span className="brand-mark"><Bus size={22} /></span>
        <div>
          <div className="login-product">Bus Timetable</div>
          <div className="muted small">Hubballi – Dharwad services</div>
        </div>
      </div>
      <form className="login-card" onSubmit={submit} noValidate={false}>
        <div>
          <h1>{mode === 'login' ? 'Log in' : 'Create a passenger account'}</h1>
          <p className="muted">{mode === 'login' ? 'Passengers, conductors and the control room use the same login.' : 'Book seats and follow your bus live.'}</p>
        </div>
        {mode === 'register' && <Field label="Full name"><input value={form.name} onChange={set('name')} required autoComplete="name" /></Field>}
        <Field label="Email"><input type="email" value={form.email} onChange={set('email')} required autoComplete="username" /></Field>
        <Field label="Password" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
          <input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Field>
        <Notice kind="error">{errorText(error)}</Notice>
        <Button type="submit" variant="primary" size="lg" block disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
        </Button>
        <button type="button" className="login-switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
          {mode === 'login' ? 'New passenger? Create an account' : 'Already have an account? Log in'}
        </button>
        {mode === 'login' && (
          <div className="login-samples">
            <p className="small muted">Sample accounts (password <code>password123</code>). Sample trips run on 20 Nov 2026.</p>
            <div className="login-sample-row">
              {SAMPLES.map(([mail, label]) => (
                <Button key={mail} onClick={() => setForm({ ...form, email: mail, password: 'password123' })}>{label}</Button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
