// mutex.js (E3): mutual exclusion per key, e.g. one lock per (trip_id, seat_no)
// or per bus / driver / platform (handbook 4.18 "Mutual exclusion per
// seat/resource").
// Node runs JavaScript on one thread, but requests still interleave at every
// `await` (e.g. while waiting for the database). This lock makes the second
// request for the same key wait until the first one has finished.

// Thrown when a lock could not be obtained within the allowed time.
export class LockTimeoutError extends Error {
  constructor(key, timeoutMs) {
    super(`Timed out after ${timeoutMs} ms waiting for lock "${key}"`);
    this.code = 'LOCK_TIMEOUT';
    this.key = key;
  }
}

// KeyedMutex: a set of named locks kept in memory.
// Waiters for one key are served first come, first served (FIFO), so no
// request can be overtaken forever.
export class KeyedMutex {
  // key -> array of waiting requests; the key is present while it is held.
  #held = new Map();

  // acquire: waits until `key` is free, then holds it.
  // Returns a release() function the caller MUST call (use try/finally).
  // Rejects with LockTimeoutError if the key stays busy longer than timeoutMs.
  // Why a timeout: a stuck holder must not block other requests forever.
  acquire(key, { timeoutMs = 5000 } = {}) {
    const waiters = this.#held.get(key);
    if (!waiters) {
      this.#held.set(key, []);
      return Promise.resolve(this.#makeRelease(key));
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, timer: null };
      waiter.timer = setTimeout(() => {
        const i = waiters.indexOf(waiter);
        if (i !== -1) waiters.splice(i, 1);
        reject(new LockTimeoutError(key, timeoutMs));
      }, timeoutMs);
      waiters.push(waiter);
    });
  }

  // runExclusive: runs fn() while holding `key` and always releases it, even
  // when fn throws. Why: forgetting release() is the classic lock bug.
  async runExclusive(key, fn, options) {
    const release = await this.acquire(key, options);
    try {
      return await fn();
    } finally {
      release();
    }
  }

  // isLocked: true while someone holds `key`. Used by tests and the dashboard.
  isLocked(key) {
    return this.#held.has(key);
  }

  // heldCount: number of keys currently held. Lets tests check that every
  // lock was released ("Locks always released", handbook 4.14).
  get heldCount() {
    return this.#held.size;
  }

  // #makeRelease: builds the release() function for one holder. It hands the
  // lock straight to the next waiter, or frees the key when nobody waits.
  // Calling it twice does nothing, so a double release cannot free a lock
  // that already belongs to the next holder.
  #makeRelease(key) {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const waiters = this.#held.get(key);
      const next = waiters.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(this.#makeRelease(key));
      } else {
        this.#held.delete(key);
      }
    };
  }
}

// acquireAll: takes several locks as one step ("all or nothing").
// Keys are de-duplicated and taken in sorted order, so two callers that need
// overlapping sets can never each hold one and wait for the other (deadlock).
// Returns { granted: true, release } or { granted: false, key } where key is
// the lock that timed out; in that case nothing stays held.
export async function acquireAll(mutex, keys, options) {
  const sorted = [...new Set(keys)].sort();
  const releases = [];
  try {
    for (const key of sorted) releases.push(await mutex.acquire(key, options));
  } catch (err) {
    releases.reverse().forEach((r) => r());
    if (err instanceof LockTimeoutError) return { granted: false, key: err.key };
    throw err;
  }
  const inReverse = [...releases].reverse();
  return { granted: true, release: () => inReverse.forEach((r) => r()) };
}
