// PassengerApp.jsx: passenger screen (FR-01 search, FR-10 book online,
// live trip tracking, own bookings). Tabs: Search, My bookings; choosing a
// trip opens its page.

import { useState } from 'react';
import { Tabs } from '../../components/ui.jsx';
import Search from './Search.jsx';
import TripPage from './TripPage.jsx';
import MyBookings from './MyBookings.jsx';

// PassengerApp: holds which tab or trip is open.
export default function PassengerApp() {
  const [tab, setTab] = useState('search');
  const [tripId, setTripId] = useState(null);

  if (tripId) return <TripPage tripId={tripId} onBack={() => setTripId(null)} />;
  return (
    <>
      <Tabs tabs={[['search', 'Search trips'], ['mine', 'My bookings']]} value={tab} onChange={setTab} />
      {tab === 'search' ? <Search onOpen={setTripId} /> : <MyBookings onOpen={setTripId} />}
    </>
  );
}
