// AppShell.jsx: frame around every logged-in screen: top bar (bus glyph +
// product name, role label, connection dot, user, log out), an optional left
// nav (operator only), the page, and a quiet footer.
import Button from './Button.jsx';
import LiveDot from './LiveDot.jsx';
import { Bus, Logout } from './icons/index.jsx';
import './AppShell.css';

// AppShell: `nav` = [[key, label, Icon]] with `navValue` / `onNav`; omit for
// a single-column screen. `narrow` limits width (the conductor's phone view).
// `theme` adds a colour theme class (e.g. 'passenger' -> claret and blue, D28).
export default function AppShell({ roleLabel, userName, onLogout, nav, navValue, onNav, narrow, theme, children }) {
  return (
    <div className={`shell ${theme ? `theme-${theme}` : ''}`}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark"><Bus size={18} /></span>
          <span className="brand-name">Bus Timetable</span>
          <span className="role-label">{roleLabel}</span>
        </div>
        <div className="topbar-right">
          <LiveDot />
          <span className="user-name">{userName}</span>
          <Button variant="ghost" icon={Logout} label="Log out" onClick={onLogout} />
        </div>
      </header>
      <div className={`shell-body ${nav ? 'with-nav' : ''}`}>
        {nav && (
          <nav className="sidenav" aria-label="Sections">
            {nav.map(([key, label, Icon]) => (
              <button key={key} type="button" className={`sidenav-item ${navValue === key ? 'is-active' : ''}`}
                aria-current={navValue === key ? 'page' : undefined} onClick={() => onNav(key)}>
                <Icon size={18} /><span>{label}</span>
              </button>
            ))}
          </nav>
        )}
        <main id="main" className={`page ${narrow ? 'page-narrow' : ''}`}>{children}</main>
      </div>
      <footer className="footer">
        <span>Constraint Based Bus Timetable Scheduling</span>
        <span>Team 3 · KLE Tech · Times in India Standard Time</span>
      </footer>
    </div>
  );
}
