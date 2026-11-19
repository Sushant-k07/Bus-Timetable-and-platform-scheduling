// MasterData.jsx: operator manages buses, drivers, platforms, stops,
// conductor logins and routes (handbook 4.20 "manage master data").
// Nothing is deleted: a resource is retired by changing its status.

import { useState } from 'react';
import Tabs from '../../components/Tabs.jsx';
import MasterTable from './MasterTable.jsx';
import RoutesPanel from './RoutesPanel.jsx';

// TABLES: what each simple list shows and which fields its form has.
//   fields: [key, label, input type, { optional, newOnly }]
export const TABLES = {
  buses: {
    id: 'bus_id', title: 'Buses', noun: 'bus',
    columns: [['registration_no', 'Registration'], ['bus_type', 'Type'], ['capacity', 'Seats']],
    fields: [['registration_no', 'Registration number', 'text'], ['bus_type', 'Type', 'text', { optional: true }], ['capacity', 'Seats', 'number']],
    statuses: ['ACTIVE', 'BREAKDOWN', 'MAINTENANCE'],
  },
  drivers: {
    id: 'driver_id', title: 'Drivers', noun: 'driver',
    columns: [['name', 'Name'], ['employee_no', 'Employee no.']],
    fields: [['name', 'Name', 'text'], ['employee_no', 'Employee number', 'text']],
    statuses: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'],
  },
  platforms: {
    id: 'platform_id', title: 'Platforms', noun: 'platform',
    columns: [['platform_code', 'Code']],
    fields: [['platform_code', 'Platform code', 'text']],
    statuses: ['ACTIVE', 'CLOSED'],
  },
  stops: {
    id: 'stop_id', title: 'Stops', noun: 'stop',
    columns: [['name', 'Name'], ['city', 'City']],
    fields: [['name', 'Name', 'text'], ['city', 'City', 'text', { optional: true }]],
    statuses: null,
  },
  conductors: {
    id: 'conductor_id', title: 'Conductors', noun: 'conductor', statusOnly: true,
    columns: [['name', 'Name'], ['email', 'Login email']],
    fields: [['name', 'Name', 'text', { newOnly: true }], ['email', 'Login email', 'email', { newOnly: true }], ['password', 'First password (8+ characters)', 'password', { newOnly: true }]],
    statuses: ['ACTIVE', 'INACTIVE'],
  },
};

// MasterData: sub-tabs; one table at a time.
export default function MasterData() {
  const [tab, setTab] = useState('buses');
  return (
    <div className="stack">
      <div className="page-head">
        <div><h1>Master data</h1><p>Nothing is deleted. Retire a bus, driver or platform by changing its status.</p></div>
      </div>
      <Tabs label="Master data tables" value={tab} onChange={setTab}
        tabs={[...Object.entries(TABLES).map(([k, c]) => [k, c.title]), ['routes', 'Routes']]} />
      {tab === 'routes' ? <RoutesPanel /> : <MasterTable key={tab} table={tab} cfg={TABLES[tab]} />}
    </div>
  );
}
