// App.jsx: picks the screen for the logged-in user's role (handbook 4.20,
// NFR-05: each role sees only its own operations). Not logged in -> login.
// Each role screen renders its own AppShell, because only the operator has
// a left nav and the conductor view is phone-width.

import { useAuth } from './lib/auth.jsx';
import Login from './screens/Login.jsx';
import PassengerApp from './screens/passenger/PassengerApp.jsx';
import ConductorApp from './screens/conductor/ConductorApp.jsx';
const OperatorApp = ({ onLogout }) => <p>Operator screen being rebuilt. <button onClick={onLogout}>Log out</button></p>;

const SCREENS = { PASSENGER: PassengerApp, CONDUCTOR: ConductorApp, OPERATOR: OperatorApp };

// App: login page, or the role's screen.
export default function App() {
  const { user, logout } = useAuth();
  if (!user) return <Login />;
  const Screen = SCREENS[user.role];
  if (!Screen) return <p style={{ padding: 24 }}>Unknown role {user.role}. <button type="button" onClick={logout}>Log out</button></p>;
  return <Screen user={user} onLogout={logout} />;
}
