// stale-filter.js (E3): drops conductor check-ins that are older than what
// was already accepted (handbook 4.14: "E3 drops stale updates").
// A phone that was offline resends its queued check-ins later; each carries a
// seq_no that grows per trip. Anything at or below the highest seq_no already
// stored for that trip is stale (old or a duplicate) and must not move the
// bus "backwards".

// StaleFilter: remembers the highest accepted seq_no per trip, in memory.
// loadLastSeq(trip_id) reads it from the database the first time a trip is
// seen, so the filter is still correct after a server restart.
export class StaleFilter {
  #lastSeq = new Map();

  constructor(loadLastSeq) {
    this.loadLastSeq = loadLastSeq;
  }

  // isStale: true when seq_no is not newer than the last accepted one.
  async isStale(trip_id, seq_no) {
    if (!this.#lastSeq.has(trip_id)) {
      const fromDb = (await this.loadLastSeq(trip_id)) ?? 0;
      // Another check may have recorded a newer value while we waited.
      if (!this.#lastSeq.has(trip_id)) this.#lastSeq.set(trip_id, fromDb);
    }
    return seq_no <= this.#lastSeq.get(trip_id);
  }

  // record: notes that seq_no was stored for the trip (only ever moves up).
  record(trip_id, seq_no) {
    if (seq_no > (this.#lastSeq.get(trip_id) ?? 0)) this.#lastSeq.set(trip_id, seq_no);
  }
}
