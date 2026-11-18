// OperatorApp.jsx: control-room screen (FR-13). Tabs: live dashboard,
// timetable (create / edit trips, assign conductors), master data.

import { useState } from 'react';
import { Tabs } from '../../components/ui.jsx';
import { todayISO } from '../../lib/format.js';
import Dashboard from './Dashboard.jsx';
import Timetable from './Timetable.jsx';
import MasterData from './MasterData.jsx';

// OperatorApp: the tab bar; the chosen date is shared by dashboard and timetable.
export default function OperatorApp() {
  const [tab, setTab] = useState('dashboard');
  const [date, setDate] = useState(todayISO());
  return (
    <>
      <Tabs tabs={[['dashboard', 'Dashboard'], ['timetable', 'Timetable'], ['master', 'Master data']]} value={tab} onChange={setTab} />
      {tab === 'dashboard' && <Dashboard date={date} setDate={setDate} />}
      {tab === 'timetable' && <Timetable date={date} setDate={setDate} />}
      {tab === 'master' && <MasterData />}
    </>
  );
}
