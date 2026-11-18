// trip-state.js (E4): trip state manager, State pattern (handbook 4.16 trip
// state diagram, 4.18 "State pattern ... allows only valid trip state
// changes", decisions D4 and D14).
//
//   SCHEDULED --first check-in--> RUNNING
//   RUNNING  <--delay > 5 / <= 5--> DELAYED                       (D4)
//   RUNNING / DELAYED --breakdown report--> BREAKDOWN              (D14)
//   BREAKDOWN --replacement bus committed--> RUNNING / DELAYED
//   RUNNING / DELAYED --ARRIVED at last stop--> COMPLETED
//   SCHEDULED / RUNNING / DELAYED / BREAKDOWN --operator cancels--> CANCELLED (D14)
//   COMPLETED and CANCELLED are final.
//
// Each state is an object that answers events; an event a state does not
// know is not allowed in that state (returns null).

// A trip counts as DELAYED when more than this many minutes late (D4).
export const DELAY_THRESHOLD_MIN = 5;

// moving: RUNNING or DELAYED, chosen by the delay (D4).
const moving = (delay_min) => (delay_min > DELAY_THRESHOLD_MIN ? 'DELAYED' : 'RUNNING');

// checkIn: next state of a moving trip after a stop check-in.
const checkIn = ({ delay_min, arrivedAtLastStop }) => (arrivedAtLastStop ? 'COMPLETED' : moving(delay_min));

const cancel = () => 'CANCELLED';

// The states. Each maps event name -> function(context) -> next status.
export const STATES = {
  SCHEDULED: { CHECK_IN: checkIn, CANCEL: cancel },
  RUNNING: { CHECK_IN: checkIn, BREAKDOWN: () => 'BREAKDOWN', CANCEL: cancel },
  DELAYED: { CHECK_IN: checkIn, BREAKDOWN: () => 'BREAKDOWN', CANCEL: cancel },
  // A bus that broke down stays BREAKDOWN on check-ins (its delay is still
  // recorded) until the replacement is committed or the trip is cancelled.
  BREAKDOWN: { CHECK_IN: () => 'BREAKDOWN', REPLACED: ({ delay_min }) => moving(delay_min), CANCEL: cancel },
  COMPLETED: {},
  CANCELLED: {},
};

// nextState: the status after `event` in state `status`, or null when that
// event is not allowed there (e.g. a check-in on a COMPLETED trip).
export function nextState(status, event, context = {}) {
  const handler = STATES[status]?.[event];
  return handler ? handler(context) : null;
}

// statesAllowing: every status in which `event` is allowed. Used as the
// `from` guard of the database update, so a trip that changed state in the
// meantime is not overwritten.
export function statesAllowing(event) {
  return Object.keys(STATES).filter((s) => STATES[s][event]);
}
