// bounded-queue.js (E3): producer-consumer queue with a fixed capacity
// (handbook 4.18). Conductor check-ins and feedback are producers; one
// consumer stores them through E2 in arrival order "without loss or
// duplication".

// BoundedQueue: FIFO buffer holding at most `capacity` items.
// put() waits while the buffer is full (back-pressure instead of dropping
// events); take() waits while it is empty.
export class BoundedQueue {
  #items = [];
  #waitingTakers = []; // consumers waiting for an item
  #waitingPutters = []; // producers waiting for free space

  constructor(capacity) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity must be a positive integer');
    this.capacity = capacity;
  }

  get size() {
    return this.#items.length;
  }

  // put: adds an item. If a consumer is already waiting it gets the item
  // directly; if the buffer is full the producer waits, with its item parked
  // in arrival order, until take() makes room. Resolves once the item is in.
  // Why park the item: a woken producer must not be overtaken by a newer
  // one, or conductor events would be stored out of order.
  put(item) {
    const taker = this.#waitingTakers.shift();
    if (taker) {
      taker(item);
      return Promise.resolve();
    }
    if (this.#items.length < this.capacity && this.#waitingPutters.length === 0) {
      this.#items.push(item);
      return Promise.resolve();
    }
    return new Promise((resolve) => this.#waitingPutters.push({ item, resolve }));
  }

  // take: removes and returns the oldest item, waiting if there is none.
  // The freed place goes to the longest-waiting producer.
  take() {
    if (this.#items.length > 0) {
      const item = this.#items.shift();
      const putter = this.#waitingPutters.shift();
      if (putter) {
        this.#items.push(putter.item);
        putter.resolve();
      }
      return Promise.resolve(item);
    }
    return new Promise((resolve) => this.#waitingTakers.push(resolve));
  }

  // waitingProducers: producers blocked because the buffer is full.
  get waitingProducers() {
    return this.#waitingPutters.length;
  }
}

// SerialWorker: one consumer that takes jobs from a BoundedQueue and runs
// them strictly one after another, in the order they were put.
// submit() returns a promise for that job's result, so the API can still
// answer the conductor with e.g. delay_min.
export class SerialWorker {
  #queue;

  // handler(job) does the work for one job (async).
  constructor(handler, { capacity = 100 } = {}) {
    this.handler = handler;
    this.#queue = new BoundedQueue(capacity);
    this.#consume();
  }

  // backlog: jobs waiting in the buffer.
  get backlog() {
    return this.#queue.size;
  }

  // submit: puts a job in the queue (waits if full) and resolves with the
  // handler's result, or rejects with the handler's error.
  submit(job) {
    return new Promise((resolve, reject) => {
      this.#queue.put({ job, resolve, reject });
    });
  }

  // #consume: the consumer loop. A failing job is reported to its own caller
  // and the loop carries on, so one bad event never stops the queue.
  async #consume() {
    for (;;) {
      const { job, resolve, reject } = await this.#queue.take();
      try {
        resolve(await this.handler(job));
      } catch (err) {
        reject(err);
      }
    }
  }
}
