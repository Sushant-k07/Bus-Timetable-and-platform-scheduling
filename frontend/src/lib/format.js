// format.js: dates and times for display. The buses run in India, so times
// are always shown in Asia/Kolkata, whatever the viewer's computer is set to.

export const TIME_ZONE = 'Asia/Kolkata';

const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });
const isoDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

// fmtTime: '08:05' for a date-time (ISO string or Date); '' for nothing.
export function fmtTime(value) {
  if (!value) return '';
  return timeFmt.format(new Date(value));
}

// fmtDate: '20 Nov 2026'.
export function fmtDate(value) {
  if (!value) return '';
  return dateFmt.format(new Date(value));
}

// todayISO: today's date in India as 'YYYY-MM-DD' (for date inputs).
export function todayISO(now = new Date()) {
  return isoDateFmt.format(now);
}

// addDays: 'YYYY-MM-DD' + n days (calendar arithmetic in UTC, so no time
// zone can shift the day).
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// stripDays: the 7 days the passenger's date strip shows for a chosen day.
// Past days are useless for booking, so the strip never starts before
// today: normally 3 days before the chosen day, but at the earliest today.
export function stripDays(date, today) {
  const start = addDays(date, -3) < today ? today : addDays(date, -3);
  return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(start, n));
}

// localDateTime: value for an <input type="datetime-local"> showing the
// India time of `value` ('2026-11-20T08:00').
export function localDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`;
}

// fromLocalDateTime: '2026-11-20T08:00' typed by the operator (India time)
// -> ISO string with +05:30, as the API expects.
export function fromLocalDateTime(value) {
  return value ? `${value}:00+05:30` : null;
}

// delayText: 'on time', '6 min late'.
export function delayText(delayMin) {
  return delayMin > 0 ? `${delayMin} min late` : 'on time';
}

// duration: '45 min' or '1 h 05 min' between two date-times (for search results).
export function duration(from, to) {
  const min = Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

// money: '₹35' (fares are whole rupees in the sample data; paise kept if present).
export function money(value) {
  const n = Number(value);
  return Number.isInteger(n) ? `₹${n}` : `₹${n.toFixed(2)}`;
}
