// E2: Data Integrity and Transaction Consistency Engine (owner: Sushant Kulkarni)
//
// E2 owns ALL stored data. Other engines never write SQL themselves; they
// call the functions exported from THIS file (the engine's only public entry).
// Handbook 4.19 names -> functions here:
//   book_seat(...)        -> bookSeat({...})
//   commit_schedule(...)  -> commitSchedule(changes, { event_id })
//   snapshot for E1       -> getSnapshot({ from, to })
// Write functions never throw for "expected" failures (seat taken, invalid
// stop, overlap, ...); they return a result object with a reason code.
// They do throw for real outages (database down) and programming errors.

export { pool, checkConnection, closePool } from './pool.js';
export { resetDatabase } from './migrate.js';
export { moveSampleToToday, SEED_DAY } from './sample-dates.js';
export { bookSeat, cancelBooking } from './bookings.js';
export { commitSchedule, getSnapshot, PLATFORM_OCCUPY_MIN } from './schedule.js';
export {
  storeLocationUpdate, storeFeedback, openDisruptionEvent, updateDisruptionStatus,
} from './conductor-events.js';
export { searchTrips, getTrip, getTripSeats, getLastLocation } from './queries.js';
export {
  getUserByEmail, getUserById, createUser, listConductors, setConductorStatus,
} from './accounts.js';
export {
  today, getTripDetail, listTrips, getStopOrder, updateTripState, getNextAffectedDeparture,
  createTrip, getBooking, listBookingsByUser, listDisruptions, listFeedback,
  acknowledgeFeedback, getDashboard,
} from './trips.js';
export { MASTER_TABLES, listRows, createRow, updateRow, listRoutes, saveRoute } from './master-data.js';
