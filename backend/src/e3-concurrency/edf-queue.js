// edf-queue.js (E3): Earliest Deadline First queue for disruption / conflict
// events (handbook 4.18). The event whose deadline comes first is handed to E1
// first. Deadline = scheduled departure of the next affected trip (D12).

// MinHeap: binary heap; smallest item (by `less`) is always at the top.
// push and pop are O(log n), peek is O(1).
export class MinHeap {
  #items = [];

  // less(a, b) returns true when a must come out before b.
  constructor(less) {
    this.less = less;
  }

  get size() {
    return this.#items.length;
  }

  // peek: the next item to come out, without removing it.
  peek() {
    return this.#items[0];
  }

  // push: adds an item and moves it up until its parent is smaller.
  push(item) {
    const a = this.#items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(a[i], a[parent])) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      i = parent;
    }
  }

  // pop: removes and returns the smallest item (undefined when empty).
  // The last item moves to the top and sinks down to its place.
  pop() {
    const a = this.#items;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (l < a.length && this.less(a[l], a[smallest])) smallest = l;
        if (r < a.length && this.less(a[r], a[smallest])) smallest = r;
        if (smallest === i) break;
        [a[i], a[smallest]] = [a[smallest], a[i]];
        i = smallest;
      }
    }
    return top;
  }
}

// toMillis: accepts a Date, an ISO string or a number of milliseconds.
function toMillis(deadline) {
  const ms = deadline instanceof Date ? deadline.getTime() : typeof deadline === 'number' ? deadline : Date.parse(deadline);
  if (Number.isNaN(ms)) throw new TypeError(`Invalid deadline: ${deadline}`);
  return ms;
}

// EdfQueue: priority queue of events ordered by deadline.
// Equal deadlines keep arrival order (a running counter breaks ties), so the
// order is always predictable.
export class EdfQueue {
  #heap = new MinHeap((a, b) => a.deadlineMs < b.deadlineMs
    || (a.deadlineMs === b.deadlineMs && a.order < b.order));
  #counter = 0;

  get size() {
    return this.#heap.size;
  }

  // enqueue: adds an event with its deadline.
  enqueue(event, deadline) {
    this.#heap.push({ event, deadlineMs: toMillis(deadline), order: this.#counter++ });
  }

  // dequeue: removes and returns the most urgent event (undefined if empty).
  dequeue() {
    return this.#heap.pop()?.event;
  }

  // peek: the most urgent event, without removing it.
  peek() {
    return this.#heap.peek()?.event;
  }
}

// EdfDispatcher: hands events to a worker one at a time, always picking the
// most urgent waiting event next.
// Why one at a time: two rescheduling jobs running together could pick the
// same spare bus; doing them in turn (plus resource locks) avoids that.
export class EdfDispatcher {
  #queue = new EdfQueue();
  #running = false;

  // worker(event) is an async function that does the actual work.
  constructor(worker) {
    this.worker = worker;
  }

  // pending: number of events still waiting (not counting the one running).
  get pending() {
    return this.#queue.size;
  }

  // submit: queues an event and returns a promise for the worker's result.
  // The promise rejects if the worker throws.
  submit(event, deadline) {
    return new Promise((resolve, reject) => {
      this.#queue.enqueue({ event, resolve, reject }, deadline);
      this.#drain();
    });
  }

  // #drain: runs waiting events in EDF order until the queue is empty.
  // It starts on the next tick, so events submitted together in the same
  // moment are all in the heap before the first one is chosen.
  async #drain() {
    if (this.#running) return;
    this.#running = true;
    await Promise.resolve();
    try {
      while (this.#queue.size > 0) {
        const job = this.#queue.dequeue();
        try {
          job.resolve(await this.worker(job.event));
        } catch (err) {
          job.reject(err);
        }
      }
    } finally {
      this.#running = false;
    }
  }
}
