// PassengerApp.jsx: passenger screen (FR-01 search, FR-02 book, FR-08 next
// bus when full, live trip tracking, own bookings). Tabs: Search trips and
// My bookings; choosing a trip opens its page.

import { useState } from 'react';
import AppShell from '../../components/AppShell.jsx';
import Tabs from '../../components/Tabs.jsx';
import { Search as SearchIcon, Ticket } from '../../components/icons/index.jsx';
import Search from './Search.jsx';
import TripPage from './TripPage.jsx';
import MyBookings from './MyBookings.jsx';
import '../../styles/theme-passenger.css';

// PassengerApp: remembers the open tab, the open trip and the last search
// (so Back returns to the same results).
export default function PassengerApp({ user, onLogout }) {
  const [tab, setTab] = useState('search');
  const [open, setOpen] = useState(null); // { trip_id, fare? }
  const [lastSearch, setLastSearch] = useState(null);

  return (
    <AppShell roleLabel="Passenger" userName={user.name} onLogout={onLogout} theme="passenger">
      {open ? (
        <TripPage tripId={open.trip_id} fare={open.fare} onBack={() => setOpen(null)} />
      ) : (
        <>
          <Tabs label="Passenger sections" value={tab} onChange={setTab}
            tabs={[['search', 'Search trips', SearchIcon], ['mine', 'My bookings', Ticket]]} />
          {tab === 'search'
            ? <Search onOpen={setOpen} saved={lastSearch} onSaved={setLastSearch} />
            : <MyBookings onOpen={setOpen} />}
        </>
      )}
    </AppShell>
  );
}
