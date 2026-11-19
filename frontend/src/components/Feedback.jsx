// Feedback.jsx: small building blocks for forms and states:
// Field (labelled input), Notice (inline message), Skeleton (loading
// placeholder), EmptyState (friendly one-liner with a bus outline).
import { Alert, Bus, CheckCircle, Clock } from './icons/index.jsx';
import './Feedback.css';

// Field: label above its input; `hint` below in muted text.
export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

const NOTICE_ICONS = { error: Alert, ok: CheckCircle, info: Clock };

// Notice: inline message with an icon (kind: error | ok | info). Nothing when empty.
export function Notice({ kind = 'info', children, action }) {
  if (!children) return null;
  const Icon = NOTICE_ICONS[kind];
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div className="grow">{children}</div>
      {action}
    </div>
  );
}

// Skeleton: grey placeholder bars while data loads (never a blank screen).
export function Skeleton({ rows = 3, height = 18 }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ height, width: `${92 - (i % 3) * 14}%` }} />
      ))}
    </div>
  );
}

// EmptyState: one friendly line, a small outline bus, optional action.
export function EmptyState({ children, action }) {
  return (
    <div className="empty">
      <Bus size={32} />
      <p>{children}</p>
      {action}
    </div>
  );
}
