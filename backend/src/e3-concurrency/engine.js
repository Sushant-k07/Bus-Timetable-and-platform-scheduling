// engine.js (E3): connects the locks and queues to E2 (storage) and E1 (solve).
// Message flow (handbook 4.12): E4 -> E3 requests/events; E3 -> E2
// lock-protected writes; E3 -> E1 EDF-ordered disruptions; E1's changes are
// locked here before E2 commits them.

import * as e2 from '../e2-database/index.js';
import { KeyedMutex, LockTimeoutError, acquireAll } from './mutex.js';
import { EdfDispatcher } from './edf-queue.js';
import { SerialWorker } from './bounded-queue.js';
import { StaleFilter } from './stale-filter.js';

// Feedback types that open a disruption event; others only alert the
// operator (handbook 4.17, decision D10).
const DISRUPTION_TYPES = new Set(['DELAY', 'BREAKDOWN']);

// resourceKeys: lock names for everything a list of schedule changes touches:
// each trip plus any bus, driver, conductor or platform it is moved to.
export function resourceKeys(changes) {
  const keys = [];
  for (const c of changes) {
    keys.push(`trip:${c.trip_id}`);
    if (c.bus_id != null) keys.push(`bus:${c.bus_id}`);
    if (c.driver_id != null) keys.push(`driver:${c.driver_id}`);
    if (c.conductor_id != null) keys.push(`conductor:${c.conductor_id}`);
    if (c.platform_id != null) keys.push(`platform:${c.platform_id}`);
  }
  return keys;
}

// delayMinutes: how late the bus is at a stop, in whole minutes (never
// negative: early buses count as 0 delay, as trips.delay_min >= 0).
export function delayMinutes(reported_at, scheduled_at) {
  const late = new Date(reported_at).getTime() - new Date(scheduled_at).getTime();
  return Math.max(0, Math.round(late / 60000));
}

// createConcurrencyEngine: builds one E3 instance.
// Options:
//   db      - E2 functions (default: the real E2; tests may pass fakes)
//   solve   - E1's solve(event) -> { status: FEASIBLE|NO_FEASIBLE, changes[],
//             affected_trips[] }; given at startup because E1 is wired in later
//   seatLockTimeoutMs     - how long a second seat request waits (D11: 5 s)
//   resourceLockTimeoutMs - how long a commit waits for bus/driver/platform locks
//   conductorQueueCapacity - size of the bounded conductor event buffer
//   maxSolveAttempts       - how many candidates to try before NO_FEASIBLE
export function createConcurrencyEngine({
  db = e2,
  solve = null,
  seatLockTimeoutMs = 5000,
  resourceLockTimeoutMs = 5000,
  conductorQueueCapacity = 100,
  maxSolveAttempts = 3,
} = {}) {
  const seatLocks = new KeyedMutex();
  const resourceLocks = new KeyedMutex();
  const staleFilter = new StaleFilter(async (trip_id) => (await db.getLastLocation(trip_id))?.seq_no ?? 0);
  const conductorQueue = new SerialWorker(handleConductorEvent, { capacity: conductorQueueCapacity });
  const disruptions = new EdfDispatcher(handleDisruption);

  // bookSeat: online or on-spot booking (handbook 4.14 sequence 2).
  // Only one request per (trip, seat) reaches E2 at a time; a second one
  // waits for the lock (D11) and E2 then answers SEAT_TAKEN. If the wait
  // exceeds the timeout the request is also refused as SEAT_TAKEN (D11).
  async function bookSeat(request) {
    const key = `seat:${request.trip_id}:${request.seat_no}`;
    try {
      return await seatLocks.runExclusive(key, () => db.bookSeat(request), { timeoutMs: seatLockTimeoutMs });
    } catch (err) {
      if (err instanceof LockTimeoutError) {
        return { ok: false, error: 'SEAT_TAKEN', detail: 'Seat is being booked by another request (lock wait timed out)' };
      }
      throw err;
    }
  }

  // cancelBooking: passes a cancellation to E2 (the seat can then be resold, D8).
  function cancelBooking(booking_id) {
    return db.cancelBooking(booking_id);
  }

  // reportLocation: a conductor stop check-in. Queued, so check-ins are
  // stored strictly in arrival order. Resolves with
  // { accepted: true, update_id, delay_min } or { accepted: false, reason }.
  // options.onStored(result): runs inside the queue right after an accepted
  // check-in is stored, before the next event is handled. E4 uses it to
  // update the trip state (RUNNING / DELAYED / COMPLETED) in the same order
  // as the check-ins; its return value is added to the result as `after`.
  function reportLocation(update, { onStored = null } = {}) {
    return conductorQueue.submit({ kind: 'LOCATION', data: update, onStored });
  }

  // reportFeedback: conductor feedback (delay, breakdown, ...). Queued like
  // check-ins. Resolves with E2's result plus `event` when a disruption
  // event was opened or merged.
  function reportFeedback(feedback) {
    return conductorQueue.submit({ kind: 'FEEDBACK', data: feedback });
  }

  // handleConductorEvent: the single consumer of the conductor queue.
  async function handleConductorEvent({ kind, data, onStored }) {
    if (kind === 'LOCATION') {
      if (await staleFilter.isStale(data.trip_id, data.seq_no)) return { accepted: false, reason: 'STALE' };
      const stored = await db.storeLocationUpdate(data);
      if (!stored.accepted) return stored;
      staleFilter.record(data.trip_id, data.seq_no);
      const result = { accepted: true, update_id: stored.update_id, delay_min: delayMinutes(data.reported_at, stored.scheduled_at) };
      if (onStored) result.after = await onStored(result);
      return result;
    }
    // FEEDBACK: store it; DELAY / BREAKDOWN also open (or merge into) one
    // disruption event. A resend (duplicate) does not open a second event.
    const stored = await db.storeFeedback(data);
    if (!stored.ok || stored.duplicate || !DISRUPTION_TYPES.has(data.type)) return stored;
    const event = await db.openDisruptionEvent({
      trip_id: data.trip_id, type: data.type, source: 'CONDUCTOR', feedback_id: stored.feedback_id,
    });
    return { ...stored, event };
  }

  // approveDisruption: operator approval (handbook 4.19). Moves the event
  // PENDING -> IN_PROGRESS and queues it for E1 in EDF order.
  // deadline = scheduled departure of the next affected trip (D12); E4
  // supplies it, either as a time or as an async function(event) -> time
  // (the event's trip is only known once it is approved).
  // Returns at once with { ok, event_id, status, done } where `done`
  // resolves with the final outcome (for the WebSocket push).
  async function approveDisruption(event_id, { deadline = Date.now() } = {}) {
    const moved = await db.updateDisruptionStatus(event_id, { from: ['PENDING'], to: 'IN_PROGRESS' });
    if (!moved.ok) return moved;
    const event = { event_id: moved.event_id, trip_id: moved.trip_id, type: moved.type, delay_min: moved.delay_min };
    const when = typeof deadline === 'function' ? ((await deadline(event)) ?? Date.now()) : deadline;
    const done = disruptions.submit(event, when);
    return { ok: true, event_id: moved.event_id, status: moved.status, trip_id: moved.trip_id, type: moved.type, done };
  }

  // raiseDisruption: operator reports a DELAY or BREAKDOWN directly
  // (handbook 4.12 (1) "operator disruption events"). Merged into an open
  // event of the same trip and type, like conductor reports.
  function raiseDisruption({ trip_id, type, delay_min = null }) {
    return db.openDisruptionEvent({ trip_id, type, source: 'OPERATOR', delay_min });
  }

  // dismissDisruption: operator decides not to act (PENDING -> DISMISSED).
  function dismissDisruption(event_id) {
    return db.updateDisruptionStatus(event_id, { from: ['PENDING'], to: 'DISMISSED' });
  }

  // markNoFeasible: event cannot be solved automatically; operator handles
  // it manually (handbook 4.14). The previous schedule stays in place.
  async function markNoFeasible(event, result) {
    await db.updateDisruptionStatus(event.event_id, { from: ['IN_PROGRESS'], to: 'NO_FEASIBLE' });
    return { event_id: event.event_id, trip_id: event.trip_id, status: 'NO_FEASIBLE', ...result };
  }

  // handleDisruption: EDF worker for one approved event (handbook 4.14
  // sequence 1): E1 solves -> E3 locks resources -> E2 commits -> locks
  // released. If the locks are refused or the commit is rolled back, E1 is
  // asked again (it then sees the new state and picks the next candidate).
  // Never throws: the result is always an outcome object.
  async function handleDisruption(event) {
    if (!solve) return markNoFeasible(event, { reason: 'NO_SOLVER' });
    let reason = null;
    try {
      for (let attempt = 1; attempt <= maxSolveAttempts; attempt++) {
        const solution = await solve(event);
        if (solution?.status !== 'FEASIBLE') {
          return markNoFeasible(event, { affected_trips: solution?.affected_trips ?? [], reason: solution?.reason });
        }
        // Nothing needs to move (e.g. a delay that pushes no other trip):
        // no locks or commit needed, the event is simply resolved.
        if (solution.changes.length === 0) {
          const resolved = await db.updateDisruptionStatus(event.event_id, { from: ['IN_PROGRESS'], to: 'RESOLVED' });
          if (!resolved.ok) throw new Error(`Could not resolve event ${event.event_id}: ${resolved.error}`);
          return { event_id: event.event_id, trip_id: event.trip_id, status: 'RESOLVED', changes: [], affected_trips: solution.affected_trips ?? [] };
        }
        const lock = await acquireAll(resourceLocks, resourceKeys(solution.changes), { timeoutMs: resourceLockTimeoutMs });
        if (!lock.granted) {
          reason = 'LOCK_REJECTED';
          continue;
        }
        let commit;
        try {
          commit = await db.commitSchedule(solution.changes, { event_id: event.event_id });
        } finally {
          lock.release();
        }
        if (commit.status === 'COMMITTED') {
          return {
            event_id: event.event_id,
            trip_id: event.trip_id,
            status: 'RESOLVED',
            changes: solution.changes,
            affected_trips: solution.affected_trips ?? commit.trip_ids,
          };
        }
        reason = commit.reason;
      }
      return markNoFeasible(event, { reason });
    } catch (err) {
      // Unexpected failure (bug or database outage): report it, keep the
      // old schedule, and leave the decision to the operator.
      try {
        return await markNoFeasible(event, { reason: 'ERROR', detail: err.message });
      } catch {
        return { event_id: event.event_id, status: 'ERROR', detail: err.message };
      }
    }
  }

  // updateTripState: trip status / delay change decided by E4's trip state
  // manager, written by E2 while holding the trip's lock, so it cannot
  // interleave with a reschedule commit of the same trip.
  // args: { from: [allowed current statuses], status?, delay_min? }
  async function updateTripState(trip_id, args) {
    const lock = await acquireAll(resourceLocks, [`trip:${trip_id}`], { timeoutMs: resourceLockTimeoutMs });
    if (!lock.granted) return { ok: false, error: 'LOCK_TIMEOUT' };
    try {
      return await db.updateTripState(trip_id, args);
    } finally {
      lock.release();
    }
  }

  // editTrip: operator changes one trip's bus, driver, conductor, platform or
  // times. Same path as a reschedule: lock what it touches, then
  // commit_schedule checks every rule in one transaction.
  // Returns E2's { status: COMMITTED | ROLLED_BACK, ... } or LOCK_REJECTED.
  async function editTrip(change) {
    const lock = await acquireAll(resourceLocks, resourceKeys([change]), { timeoutMs: resourceLockTimeoutMs });
    if (!lock.granted) return { status: 'ROLLED_BACK', reason: 'LOCK_REJECTED', detail: lock.key };
    try {
      return await db.commitSchedule([change]);
    } finally {
      lock.release();
    }
  }

  // createTrip: operator adds a trip. Its bus, driver and platform are locked
  // while E2 checks for overlaps and inserts it.
  async function createTrip(trip) {
    const keys = [`bus:${trip.bus_id}`, `driver:${trip.driver_id}`];
    if (trip.platform_id != null) keys.push(`platform:${trip.platform_id}`);
    if (trip.conductor_id != null) keys.push(`conductor:${trip.conductor_id}`);
    const lock = await acquireAll(resourceLocks, keys, { timeoutMs: resourceLockTimeoutMs });
    if (!lock.granted) return { ok: false, error: 'LOCK_TIMEOUT' };
    try {
      return await db.createTrip(trip);
    } finally {
      lock.release();
    }
  }

  // lockResources: E1 -> E3 lock request for given keys (e.g. 'bus:4').
  // Returns { granted: true, release } or { granted: false, key }.
  function lockResources(keys, { timeoutMs = resourceLockTimeoutMs } = {}) {
    return acquireAll(resourceLocks, keys, { timeoutMs });
  }

  // stats: current lock and queue sizes, for the operator dashboard and tests.
  function stats() {
    return {
      seat_locks_held: seatLocks.heldCount,
      resource_locks_held: resourceLocks.heldCount,
      disruptions_waiting: disruptions.pending,
      conductor_backlog: conductorQueue.backlog,
    };
  }

  return {
    bookSeat, cancelBooking, reportLocation, reportFeedback,
    approveDisruption, raiseDisruption, dismissDisruption, updateTripState, editTrip, createTrip,
    lockResources, stats,
  };
}
