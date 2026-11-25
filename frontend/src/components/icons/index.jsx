// icons: small inline SVG icons (24 px grid, 1.75 px strokes, currentColor).
// Decorative by default (aria-hidden); a button that shows only an icon
// must carry its own aria-label.

// Icon: shared <svg> wrapper so every icon has the same size and stroke.
function Icon({ size = 18, children, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {children}
    </svg>
  );
}

// Bus: the logo mark and the empty-state picture.
export const Bus = (p) => (
  <Icon {...p}>
    <rect x="4" y="3" width="16" height="15" rx="3" />
    <path d="M4 11h16M8 18v2M16 18v2" />
    <circle cx="8" cy="14.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="16" cy="14.5" r="1" fill="currentColor" stroke="none" />
  </Icon>
);
export const Clock = (p) => (<Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Icon>);
export const Check = (p) => (<Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>);
export const CheckCircle = (p) => (<Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M8 12.5l2.8 2.8L16 10" /></Icon>);
export const Play = (p) => (<Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M10.5 9l4.5 3-4.5 3z" fill="currentColor" /></Icon>);
export const Alert = (p) => (<Icon {...p}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></Icon>);
export const Wrench = (p) => (<Icon {...p}><path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z" /></Icon>);
export const XCircle = (p) => (<Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M9 9l6 6M15 9l-6 6" /></Icon>);
export const Close = (p) => (<Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>);
export const Calendar = (p) => (<Icon {...p}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></Icon>);
export const Ticket = (p) => (<Icon {...p}><path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" /><path d="M14 7v10" strokeDasharray="2 2" /></Icon>);
export const User = (p) => (<Icon {...p}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></Icon>);
export const Users = (p) => (<Icon {...p}><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 6.5a3 3 0 0 1 0 5.5M17 14.5a5.5 5.5 0 0 1 3.5 4.5" /></Icon>);
export const MapPin = (p) => (<Icon {...p}><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Icon>);
export const Road = (p) => (<Icon {...p}><path d="M8 3L5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3" /></Icon>);
export const Grid = (p) => (<Icon {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Icon>);
export const List = (p) => (<Icon {...p}><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></Icon>);
export const Database = (p) => (<Icon {...p}><ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" /></Icon>);
export const Plus = (p) => (<Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>);
export const Edit = (p) => (<Icon {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></Icon>);
export const Arrow = (p) => (<Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>);
export const Back = (p) => (<Icon {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Icon>);
export const Swap = (p) => (<Icon {...p}><path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5" /></Icon>);
export const Search = (p) => (<Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></Icon>);
export const Signal = (p) => (<Icon {...p}><path d="M5 18v-2M9.5 18v-5M14 18v-8M18.5 18V6" /></Icon>);
export const Logout = (p) => (<Icon {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" /></Icon>);
export const Wheel = (p) => (<Icon {...p}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2" /><path d="M12 4v6M5.2 15.5l5-2.5M18.8 15.5l-5-2.5" /></Icon>);
