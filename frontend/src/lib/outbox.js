// outbox.js: the conductor's offline queue (handbook 4.14: "No network:
// update queued on phone and sent later in order").
// Every conductor action (check-in, on-spot ticket, feedback) goes into the
// outbox first, already carrying its seq_no / client_request_id, and is then
// sent. If the network is down it stays saved on the phone and is sent, in
// the same order, when the connection returns. The server's seq_no check and
// client_request_id make a resend harmless (STALE / same booking).

// safeStorage: localStorage that never throws (private mode, blocked storage)
// and falls back to memory, so the queue still works for this session.
export function safeStorage(backing = globalThis.localStorage) {
  const memory = new Map();
  return {
    getItem(k) {
      try { return backing?.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
    },
    setItem(k, v) {
      memory.set(k, v);
      try { backing?.setItem(k, v); } catch { /* keep in memory only */ }
    },
    removeItem(k) {
      memory.delete(k);
      try { backing?.removeItem(k); } catch { /* ignore */ }
    },
  };
}

// createOutbox: a persistent first-in-first-out queue.
//   storage   where the queue is kept (survives a page reload)
//   key       storage key, e.g. 'outbox:conductor:1'
//   send(item) -> Promise; rejects with { status: 0 } when offline
//   onResult(item, { ok, data | error }) called once per item when the
//             server has answered (success or a real error)
export function createOutbox({ storage, key, send, onResult = () => {} }) {
  let flushing = null;

  // load / save: the queue as JSON in storage.
  const load = () => {
    try { return JSON.parse(storage.getItem(key) ?? '[]'); } catch { return []; }
  };
  const save = (items) => storage.setItem(key, JSON.stringify(items));

  // flush: sends waiting items oldest first. Stops at the first network
  // failure (keeps it and everything after it, so order is kept). An item
  // the server answered, even with an error, is done and removed.
  async function flushNow() {
    for (;;) {
      const items = load();
      if (items.length === 0) return { sent: true, pending: 0 };
      const item = items[0];
      let outcome;
      try {
        outcome = { ok: true, data: await send(item) };
      } catch (error) {
        if (error?.status === 0) return { sent: false, pending: items.length };
        outcome = { ok: false, error };
      }
      save(load().filter((x) => x.id !== item.id));
      onResult(item, outcome);
    }
  }

  // flush: only one flush runs at a time; others wait for it.
  function flush() {
    if (!flushing) flushing = flushNow().finally(() => { flushing = null; });
    return flushing;
  }

  return {
    // add: queue an item ({ id, method, path, body, label }) and try to send.
    add(item) {
      save([...load(), item]);
      return flush();
    },
    flush,
    // pending: items still waiting to be sent.
    pending: () => load(),
  };
}

// nextSeq: the next check-in number for a trip. Higher than anything this
// phone used before AND than the last one the server has (serverLast), so a
// new check-in is never mistaken for an old one.
export function nextSeq(storage, trip_id, serverLast = 0) {
  const k = `seq:trip:${trip_id}`;
  const used = Number(storage.getItem(k) ?? 0);
  const next = Math.max(used, serverLast ?? 0) + 1;
  storage.setItem(k, String(next));
  return next;
}

// requestId: a unique id for one action, so a resend is recognised.
export function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
