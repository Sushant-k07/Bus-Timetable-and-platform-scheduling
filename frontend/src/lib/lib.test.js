// Tests for the frontend logic that runs without a browser: the offline
// outbox (order kept, resend after network loss) and time formatting.
// Run with:  cd frontend && npm test

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox, nextSeq, safeStorage } from './outbox.js';
import { addDays, fmtTime, fromLocalDateTime, localDateTime, stripDays, todayISO, delayText } from './format.js';

// memoryStorage: a Map pretending to be localStorage.
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// item: one queued action.
const item = (n) => ({ id: `i${n}`, label: `action ${n}`, method: 'POST', path: '/x', body: { n } });

describe('outbox (conductor offline queue)', () => {
  test('online: items are sent at once, in order, and results reported', async () => {
    const sent = [];
    const results = [];
    const box = createOutbox({
      storage: memoryStorage(), key: 'q',
      send: async (it) => { sent.push(it.body.n); return { ok: it.body.n }; },
      onResult: (it, r) => results.push([it.id, r.ok]),
    });
    await box.add(item(1));
    await box.add(item(2));
    assert.deepEqual(sent, [1, 2]);
    assert.deepEqual(results, [['i1', true], ['i2', true]]);
    assert.equal(box.pending().length, 0);
  });

  test('offline: items wait (kept in storage) and go out in order when the network returns', async () => {
    let online = false;
    const sent = [];
    const storage = memoryStorage();
    const send = async (it) => {
      if (!online) throw Object.assign(new Error('offline'), { status: 0 });
      sent.push(it.body.n);
      return {};
    };
    const box = createOutbox({ storage, key: 'q', send });
    for (const n of [1, 2, 3]) {
      const r = await box.add(item(n));
      assert.equal(r.sent, false);
    }
    assert.equal(box.pending().length, 3);
    // the page is reloaded: a new outbox on the same storage still has them
    const again = createOutbox({ storage, key: 'q', send });
    online = true;
    const r = await again.flush();
    assert.deepEqual([r.sent, r.pending], [true, 0]);
    assert.deepEqual(sent, [1, 2, 3]);
  });

  test('a real server error (e.g. 409 SEAT_TAKEN) is reported and does not block the queue', async () => {
    const results = [];
    const box = createOutbox({
      storage: memoryStorage(), key: 'q',
      send: async (it) => {
        if (it.body.n === 1) throw Object.assign(new Error('taken'), { status: 409, code: 'SEAT_TAKEN' });
        return { done: it.body.n };
      },
      onResult: (it, r) => results.push([it.id, r.ok, r.error?.code ?? null]),
    });
    await box.add(item(1));
    await box.add(item(2));
    assert.deepEqual(results, [['i1', false, 'SEAT_TAKEN'], ['i2', true, null]]);
  });

  test('two flushes at once do not send an item twice', async () => {
    let calls = 0;
    const box = createOutbox({ storage: memoryStorage(), key: 'q', send: async () => { calls++; await new Promise((r) => setTimeout(r, 5)); } });
    await Promise.all([box.add(item(1)), box.flush(), box.flush()]);
    assert.equal(calls, 1);
  });

  test('nextSeq grows past both this phone\'s and the server\'s last number', () => {
    const s = memoryStorage();
    assert.equal(nextSeq(s, 1, 0), 1);
    assert.equal(nextSeq(s, 1, 0), 2);
    assert.equal(nextSeq(s, 1, 7), 8); // server knows 7 (e.g. another phone)
    assert.equal(nextSeq(s, 2, 0), 1); // trips are separate
  });

  test('safeStorage falls back to memory when storage throws', () => {
    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    const s = safeStorage(broken);
    s.setItem('a', '1');
    assert.equal(s.getItem('a'), '1');
  });
});

describe('time formatting (India time)', () => {
  test('times are shown in IST whatever the computer zone', () => {
    assert.equal(fmtTime('2026-11-20T02:30:00.000Z'), '08:00');
    assert.equal(localDateTime('2026-11-20T02:30:00.000Z'), '2026-11-20T08:00');
    assert.equal(fromLocalDateTime('2026-11-20T08:00'), '2026-11-20T08:00:00+05:30');
    assert.equal(todayISO(new Date('2026-11-19T20:00:00Z')), '2026-11-20'); // already the 20th in India
    assert.equal(delayText(0), 'on time');
    assert.equal(delayText(6), '6 min late');
  });
});

describe('passenger date strip', () => {
  test('addDays crosses month ends', () => {
    assert.equal(addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  });
  test('never shows a day before today', () => {
    const days = stripDays('2026-11-26', '2026-11-26');
    assert.deepEqual(days, ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
    assert.equal(stripDays('2026-11-27', '2026-11-26')[0], '2026-11-26'); // tomorrow chosen: still starts today
  });
  test('a day far ahead is shown in the middle of the week', () => {
    assert.deepEqual(stripDays('2026-12-10', '2026-11-26').slice(2, 5), ['2026-12-09', '2026-12-10', '2026-12-11']);
    assert.equal(stripDays('2026-12-10', '2026-11-26')[0], '2026-12-07');
  });
});
