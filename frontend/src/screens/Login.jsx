// Login.jsx: log in (all roles) or sign up as a passenger.

import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { Field, Message, errorText } from '../components/ui.jsx';

// Sample accounts from db/seed (development only), shown as one-click helpers.
const SAMPLES = [
  ['operator@bus.local', 'Operator'],
  ['conductor1@bus.local', 'Conductor (trips 1, 2, 5)'],
  ['anil@example.com', 'Passenger'],
];

// Login: the login / sign-up form.
export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // submit: calls login or register; on success the app switches screen.
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(email, password);
      else await register(name, email, password);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="login page">
      <form className="card stack" onSubmit={submit}>
        <h1>🚌 Bus Timetable</h1>
        <p className="muted">{mode === 'login' ? 'Log in to continue.' : 'Create a passenger account.'}</p>
        {mode === 'register' && (
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></Field>
        )}
        <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></Field>
        <Field label="Password">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Field>
        <Message kind="error">{errorText(error)}</Message>
        <button className="btn primary big block" disabled={busy}>{mode === 'login' ? 'Log in' : 'Sign up'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
          {mode === 'login' ? 'New passenger? Create an account' : 'Already have an account? Log in'}
        </button>
        {mode === 'login' && (
          <div className="hint">
            <div>Sample accounts (password <code>password123</code>), trips on 20 Nov 2026:</div>
            <div className="row" style={{ marginTop: 6 }}>
              {SAMPLES.map(([mail, label]) => (
                <button key={mail} type="button" className="btn" onClick={() => { setEmail(mail); setPassword('password123'); }}>{label}</button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
