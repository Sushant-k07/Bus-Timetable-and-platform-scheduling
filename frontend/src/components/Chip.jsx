// Chip.jsx: a status chip (icon + text, tinted background). Used for trip,
// booking, event and resource statuses.
import * as Icons from './icons/index.jsx';
import { chipFor } from './statusChip.js';
import './Chip.css';

// Chip: `status` picks tone/icon/label; `delay` adds '+N min'; `children`
// overrides the label (e.g. for a custom tag).
export default function Chip({ status, delay = 0, children, tone }) {
  const c = chipFor(status, delay);
  const Icon = Icons[c.icon] ?? Icons.Clock;
  return (
    <span className={`chip chip-${tone ?? c.tone}`}>
      <Icon size={14} />
      <span>{children ?? c.label}</span>
    </span>
  );
}
