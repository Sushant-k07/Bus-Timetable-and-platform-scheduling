// LiveDot.jsx: connection indicator for the header: green dot "Live" when
// updates arrive by WebSocket, amber "Updating every 10 s" on the polling
// fallback, nothing when the current screen has no live view.
import { useConnectionMode } from '../lib/live.js';
import { Signal } from './icons/index.jsx';
import './LiveDot.css';

// LiveDot: reads the shared connection summary from lib/live.js.
export default function LiveDot() {
  const mode = useConnectionMode();
  if (!mode) return null;
  const live = mode === 'live';
  return (
    <span className={`livedot ${live ? 'is-live' : 'is-polling'}`} role="status">
      <span className="livedot-dot" aria-hidden="true" />
      {live ? 'Live' : <><Signal size={14} /> Updating every 10 s</>}
    </span>
  );
}
