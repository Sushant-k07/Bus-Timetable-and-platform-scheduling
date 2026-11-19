// OperatorApp.jsx: control-room screen (FR-09, FR-13; desktop first).
// Left nav: live dashboard, timetable (create / edit trips, assign
// conductors), master data. The chosen day is shared by dashboard and
// timetable.

import { useState } from 'react';
import AppShell from '../../components/AppShell.jsx';
import { Database, Grid, List } from '../../components/icons/index.jsx';
import { todayISO } from '../../lib/format.js';
import Dashboard from './Dashboard.jsx';
import Timetable from './Timetable.jsx';
import MasterData from './MasterData.jsx';
import './operator.css';

const NAV = [['dashboard', 'Dashboard', Grid], ['timetable', 'Timetable', List], ['master', 'Master data', Database]];

// OperatorApp: the shell with the left nav and the chosen section.
export default function OperatorApp({ user, onLogout }) {
  const [section, setSection] = useState('dashboard');
  const [date, setDate] = useState(todayISO());
  return (
    <AppShell roleLabel="Control room" userName={user.name} onLogout={onLogout} nav={NAV} navValue={section} onNav={setSection}>
      {section === 'dashboard' && <Dashboard date={date} setDate={setDate} />}
      {section === 'timetable' && <Timetable date={date} setDate={setDate} />}
      {section === 'master' && <MasterData />}
    </AppShell>
  );
}
