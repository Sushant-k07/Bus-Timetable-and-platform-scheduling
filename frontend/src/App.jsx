// App.jsx: picks the screen for the logged-in user's role (handbook 4.20:
// each role sees only its own operations). Not logged in -> login page.

import { useAuth } from './lib/auth.jsx';
import Login from './screens/Login.jsx';
import PassengerApp from './screens/passenger/PassengerApp.jsx';
import ConductorApp from './screens/conductor/ConductorApp.jsx';
import OperatorApp from './screens/operator/OperatorApp.jsx';

const SCREENS = { PASSENGER: PassengerApp, CONDUCTOR: ConductorApp, OPERATOR: OperatorApp };
const ROLE_NAMES = { PASSENGER: 'Passenger', CONDUCTOR: 'Conductor', OPERATOR: 'Control room' };

// App: top bar with who is logged in, and the role's screen below it.
export default function App() {
  const { user, logout } = useAuth();
  if (!user) return <Login />;
  const Screen = SCREENS[user.role];
  return (
    <>
      <header className="topbar">
        <span className="brand">🚌 Bus Timetable</span>
        <span className="row small">
          <span className="muted">{ROLE_NAMES[user.role]} ·</span> {user.name}
          <button className="btn" onClick={logout}>Log out</button>
        </span>
      </header>
      <main className="page">
        {Screen ? <Screen user={user} /> : <p>Unknown role {user.role}</p>}
      </main>
    </>
  );
}
