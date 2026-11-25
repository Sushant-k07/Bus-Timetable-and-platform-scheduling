// KpiStrip.jsx: four headline numbers for the day: active trips, delayed,
// breakdowns and open alerts (approvals + unread feedback).

import { Alert, Bus, Clock, Wrench } from '../../components/icons/index.jsx';

// KpiStrip: data = the dashboard response.
export default function KpiStrip({ data }) {
  const alerts = data.pending_approvals.length + data.pending_feedback.length;
  const items = [
    { label: 'Active trips', value: data.active_trips.length, icon: Bus, tone: 'brand', hint: `${data.trips.length} trips today` },
    { label: 'Delayed', value: data.counts.DELAYED ?? 0, icon: Clock, tone: 'warn', hint: 'more than 5 min late' },
    { label: 'Breakdowns', value: data.counts.BREAKDOWN ?? 0, icon: Wrench, tone: 'danger', hint: 'waiting for a bus' },
    { label: 'Open alerts', value: alerts, icon: Alert, tone: alerts ? 'warn' : 'ok', hint: `${data.pending_approvals.length} to approve` },
  ];
  return (
    <ul className="kpis b-span-4" aria-label="Today at a glance">
      {items.map((k) => (
        <li key={k.label} className={`kpi kpi-${k.tone} lift`}>
          <span className="kpi-icon"><k.icon size={18} /></span>
          <span className="kpi-label">{k.label}</span>
          <span className="kpi-value num">{k.value}</span>
          <span className="kpi-hint">{k.hint}</span>
        </li>
      ))}
    </ul>
  );
}
