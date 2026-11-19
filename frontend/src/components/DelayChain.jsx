// DelayChain.jsx: the chain of trips a disruption touches, A -> B -> C,
// with how many minutes each one slipped and its new bus when it changed.
// In preview mode (before approval) it lists the trips that may move.
import { Arrow, Bus, Clock } from './icons/index.jsx';
import './DelayChain.css';

// DelayChain: items = [{ trip_id, label?, minutes?, busFrom?, busTo? }].
export default function DelayChain({ items, preview }) {
  if (!items.length) return null;
  return (
    <ol className="dchain" aria-label={preview ? 'Trips that may change' : 'Trips that changed'}>
      {items.map((x, i) => (
        <li key={x.trip_id} className="dchain-item">
          {i > 0 && <Arrow size={16} className="dchain-arrow" />}
          <div className={`dchain-node ${!preview && x.minutes > 0 ? 'is-late' : ''}`}>
            <span className="dchain-trip">Trip {x.trip_id}</span>
            {x.label && <span className="dchain-label">{x.label}</span>}
            {!preview && (
              <span className="dchain-delta num">
                <Clock size={13} /> {x.minutes > 0 ? `+${x.minutes} min` : 'on time'}
              </span>
            )}
            {!preview && x.busTo && x.busTo !== x.busFrom && (
              <span className="dchain-delta"><Bus size={13} /> {x.busTo}</span>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
