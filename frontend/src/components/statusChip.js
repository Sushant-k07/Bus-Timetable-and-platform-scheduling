// statusChip.js: which tone, icon and words each status gets. Kept apart from
// the component so it can be tested without React. Status is never shown by
// colour alone: every entry has an icon name and a text label.

const MAP = {
  SCHEDULED: { tone: 'neutral', icon: 'Clock', label: 'Scheduled' },
  RUNNING: { tone: 'ok', icon: 'Play', label: 'Running' },
  DELAYED: { tone: 'warn', icon: 'Clock', label: 'Delayed' },
  BREAKDOWN: { tone: 'danger', icon: 'Wrench', label: 'Breakdown' },
  CANCELLED: { tone: 'danger', icon: 'XCircle', label: 'Cancelled' },
  COMPLETED: { tone: 'neutral', icon: 'CheckCircle', label: 'Completed' },
  CONFIRMED: { tone: 'ok', icon: 'CheckCircle', label: 'Confirmed' },
  ON_SPOT: { tone: 'brand', icon: 'Ticket', label: 'On-spot' },
  ONLINE: { tone: 'neutral', icon: 'Ticket', label: 'Online' },
  PENDING: { tone: 'warn', icon: 'Alert', label: 'Pending' },
  IN_PROGRESS: { tone: 'brand', icon: 'Clock', label: 'In progress' },
  RESOLVED: { tone: 'ok', icon: 'CheckCircle', label: 'Resolved' },
  NO_FEASIBLE: { tone: 'danger', icon: 'Alert', label: 'No solution' },
  DISMISSED: { tone: 'neutral', icon: 'XCircle', label: 'Dismissed' },
  ACKNOWLEDGED: { tone: 'neutral', icon: 'Check', label: 'Read' },
  ACTIVE: { tone: 'ok', icon: 'CheckCircle', label: 'Active' },
  ON_TIME: { tone: 'ok', icon: 'CheckCircle', label: 'On time' },
};

// chipFor: { tone, icon, label } for a status. DELAYED with minutes reads
// 'Delayed +6 min'; a RUNNING trip more than 0 min late still shows its
// minutes so the passenger sees them. Unknown statuses fall back to neutral.
export function chipFor(status, delayMin = 0) {
  const base = MAP[status] ?? { tone: 'neutral', icon: 'Clock', label: humanize(status) };
  if ((status === 'DELAYED' || status === 'RUNNING') && delayMin > 0) {
    return { ...base, label: `${base.label} +${delayMin} min` };
  }
  return base;
}

// humanize: 'ROAD_BLOCK' -> 'Road block'.
export function humanize(value) {
  const s = String(value ?? '').replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
