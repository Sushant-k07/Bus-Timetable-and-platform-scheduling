// Toast.jsx: short notices in the corner (live alerts, results of queued
// conductor actions). Announced to screen readers through aria-live.
import { createContext, useCallback, useContext, useState } from 'react';
import { Alert, CheckCircle, Clock } from './icons/index.jsx';
import './Toast.css';

const ToastContext = createContext(() => {});
const ICONS = { info: Clock, ok: CheckCircle, error: Alert };

// ToastProvider: holds up to 4 toasts; each disappears after 6 s.
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  // notify: shows a toast. kind: 'info' | 'ok' | 'error'.
  const notify = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setItems((xs) => [...xs, { id, text, kind }].slice(-4));
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 6000);
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => {
          const Icon = ICONS[t.kind];
          return <div key={t.id} className={`toast toast-${t.kind}`}><Icon size={18} /><span>{t.text}</span></div>;
        })}
      </div>
    </ToastContext.Provider>
  );
}

// useToast: returns notify(text, kind).
export function useToast() {
  return useContext(ToastContext);
}
