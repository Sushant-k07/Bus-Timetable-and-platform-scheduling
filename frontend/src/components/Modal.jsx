// Modal.jsx: Modal (centred dialog), Drawer (panel from the right) and a
// confirm dialog available anywhere through useConfirm(). Escape closes,
// focus moves into the dialog and returns to where it was on close.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Button from './Button.jsx';
import { Close } from './icons/index.jsx';
import './Modal.css';

// useDialog: shared behaviour: focus the panel, close on Escape, restore focus.
function useDialog(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    const first = ref.current?.querySelector('[data-autofocus], input, select, textarea, button:not([data-close])');
    (first ?? ref.current)?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [open, onClose]);
  return ref;
}

// Panel: the markup both dialogs share; `kind` is 'modal' or 'drawer'.
function Panel({ kind, open, onClose, title, children, footer, wide }) {
  const ref = useDialog(open, onClose);
  if (!open) return null;
  return (
    <div className={`overlay overlay-${kind}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`panel panel-${kind} ${wide ? 'panel-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="panel-head">
          <h2>{title}</h2>
          <Button variant="ghost" icon={Close} label="Close" onClick={onClose} data-close />
        </header>
        <div className="panel-body">{children}</div>
        {footer && <footer className="panel-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export const Modal = (props) => <Panel kind="modal" {...props} />;
export const Drawer = (props) => <Panel kind="drawer" {...props} />;

const ConfirmContext = createContext(async () => false);

// ConfirmProvider: one shared confirm dialog for the whole app.
export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  // confirm: opens the dialog; resolves true (confirmed) or false.
  const confirm = useCallback((opts) => new Promise((resolve) => setAsk({ ...opts, resolve })), []);
  const answer = (value) => { ask?.resolve(value); setAsk(null); };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(ask)}
        onClose={() => answer(false)}
        title={ask?.title ?? 'Are you sure?'}
        footer={(
          <>
            <Button size="lg" onClick={() => answer(false)}>{ask?.cancelLabel ?? 'Go back'}</Button>
            <Button size="lg" variant={ask?.danger ? 'danger' : 'primary'} onClick={() => answer(true)} data-autofocus>{ask?.confirmLabel ?? 'Confirm'}</Button>
          </>
        )}
      >
        <p>{ask?.body}</p>
      </Modal>
    </ConfirmContext.Provider>
  );
}

// useConfirm: `await confirm({ title, body, confirmLabel, danger })`.
export function useConfirm() {
  return useContext(ConfirmContext);
}
