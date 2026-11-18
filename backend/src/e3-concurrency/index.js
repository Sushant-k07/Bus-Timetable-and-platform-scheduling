// E3: Resource Allocation and Concurrency Control Engine (owner: Satvik TM)
//
// The engine's only public entry. Lock and queue state lives in memory
// (handbook 4.20); all stored data goes through E2.
//   createConcurrencyEngine({ solve })  -> one E3 instance with:
//     bookSeat, cancelBooking            seat lock per (trip_id, seat_no), D11
//     reportLocation, reportFeedback     bounded producer-consumer queue +
//                                        stale-update filter
//     approveDisruption, dismissDisruption  EDF queue -> E1 solve -> resource
//                                        locks -> E2 commit_schedule
//     lockResources, stats
// The building blocks are exported too, for tests and for E1/E4 if needed.

export { createConcurrencyEngine, resourceKeys, delayMinutes } from './engine.js';
export { KeyedMutex, LockTimeoutError, acquireAll } from './mutex.js';
export { MinHeap, EdfQueue, EdfDispatcher } from './edf-queue.js';
export { BoundedQueue, SerialWorker } from './bounded-queue.js';
export { StaleFilter } from './stale-filter.js';
