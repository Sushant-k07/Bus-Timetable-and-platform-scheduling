// App.jsx: picks the screen for the logged-in user's role (handbook 4.20,
// NFR-05: each role sees only its own operations). Not logged in -> the
// public home page (D26); the log-in card (D27) opens over it.
// Each role screen renders its own AppShell, because only the operator has
// a left nav and the conductor view is phone-width.

import { useState } from 'react';
import { useAuth } from './lib/auth.jsx';
import Landing from './screens/landing/Landing.jsx';
import Login from './screens/Login.jsx';
import PassengerApp from './screens/passenger/PassengerApp.jsx';
import ConductorApp from './screens/conductor/ConductorApp.jsx';
import OperatorApp from './screens/operator/OperatorApp.jsx';

const SCREENS = { PASSENGER: PassengerApp, CONDUCTOR: ConductorApp, OPERATOR: OperatorApp };

// App: login page, or the role's screen.
export default function App() {
  const { user, logout } = useAuth();
  const [login, setLogin] = useState(null); // null = home page, else { email }
  if (!user) {
    return (
      <>
        <Landing onLogin={(email = '') => setLogin({ email })} />
        {login && <Login key={login.email} initialEmail={login.email} onBack={() => setLogin(null)} />}
      </>
    );
  }
  const Screen = SCREENS[user.role];
  if (!Screen) return <p style={{ padding: 24 }}>Unknown role {user.role}. <button type="button" onClick={logout}>Log out</button></p>;
  return <Screen user={user} onLogout={logout} />;
}
