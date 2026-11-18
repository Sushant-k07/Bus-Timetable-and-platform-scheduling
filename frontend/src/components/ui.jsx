// ui.jsx: small building blocks used by all three screens.

import { createContext, useCallback, useContext, useState } from 'react';

// Badge: coloured status label (trip, booking, event or feedback status).
export function Badge({ status }) {
  return <span className={`badge ${status}`}>{String(status ?? '').replace('_', ' ')}</span>;
}

// Message: an inline error / success / info box (nothing when text is empty).
export function Message({ kind = 'info', children }) {
  if (!children) return null;
  return <div className={`msg ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

// Field: a labelled form input.
export function Field({ label, children }) {
  return <label className="field">{label}{children}</label>;
}

// LiveIndicator: shows whether updates arrive live or by 10 s polling.
export function LiveIndicator({ mode }) {
  return <span className={`live ${mode === 'live' ? 'on' : ''}`}>{mode === 'live' ? 'Live' : 'Updating every 10 s'}</span>;
}

// Tabs: a row of tab buttons; `value` is the active key.
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} className={`tab ${value === key ? 'active' : ''}`} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// errorText: a readable message from an ApiError (or anything thrown).
export function errorText(err) {
  if (!err) return '';
  const known = {
    SEAT_TAKEN: 'Sorry, that seat was just taken. Please pick another one.',
    INVALID_CREDENTIALS: 'Wrong email or password.',
    FORBIDDEN: err.message,
    RESOURCE_OVERLAP: 'That bus or driver is already busy at that time.',
    PLATFORM_OVERLAP: 'That platform is already used within 15 minutes of this departure.',
  };
  return known[err.code] ?? err.message ?? String(err);
}

// Toasts: short pop-up notices (live alerts, results of queued actions).
const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  // notify: shows a toast for 6 s. kind: 'info' | 'ok' | 'error'.
  const notify = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setItems((xs) => [...xs, { id, text, kind }].slice(-4));
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 6000);
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </ToastContext.Provider>
  );
}

// useToast: returns notify(text, kind).
export function useToast() {
  return useContext(ToastContext);
}
