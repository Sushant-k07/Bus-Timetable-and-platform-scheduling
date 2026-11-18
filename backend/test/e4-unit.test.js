// E4 unit tests without the database: trip state machine (State pattern),
// notifier (Observer pattern), password hashing and login tokens.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { nextState, statesAllowing, STATES } from '../src/e4-web/trip-state.js';
import { Notifier } from '../src/e4-web/notifier.js';
import { hashPassword, verifyPassword } from '../src/e4-web/passwords.js';
import { signToken, verifyToken } from '../src/e4-web/auth.js';

describe('trip state manager (State pattern, D4, D14)', () => {
  test('first check-in starts the trip; delay over 5 min means DELAYED, 5 or less RUNNING', () => {
    assert.equal(nextState('SCHEDULED', 'CHECK_IN', { delay_min: 0 }), 'RUNNING');
    assert.equal(nextState('SCHEDULED', 'CHECK_IN', { delay_min: 6 }), 'DELAYED');
    assert.equal(nextState('RUNNING', 'CHECK_IN', { delay_min: 5 }), 'RUNNING');
    assert.equal(nextState('RUNNING', 'CHECK_IN', { delay_min: 6 }), 'DELAYED');
    assert.equal(nextState('DELAYED', 'CHECK_IN', { delay_min: 5 }), 'RUNNING');
  });

  test('arriving at the last stop completes the trip', () => {
    assert.equal(nextState('DELAYED', 'CHECK_IN', { delay_min: 20, arrivedAtLastStop: true }), 'COMPLETED');
  });

  test('breakdown only from RUNNING or DELAYED; replacement brings it back', () => {
    assert.deepEqual(statesAllowing('BREAKDOWN'), ['RUNNING', 'DELAYED']);
    assert.equal(nextState('SCHEDULED', 'BREAKDOWN'), null);
    assert.equal(nextState('BREAKDOWN', 'CHECK_IN', { delay_min: 30 }), 'BREAKDOWN');
    assert.equal(nextState('BREAKDOWN', 'REPLACED', { delay_min: 30 }), 'DELAYED');
    assert.equal(nextState('BREAKDOWN', 'REPLACED', { delay_min: 0 }), 'RUNNING');
  });

  test('operator may cancel SCHEDULED, RUNNING, DELAYED, BREAKDOWN; final states accept nothing', () => {
    assert.deepEqual(statesAllowing('CANCEL'), ['SCHEDULED', 'RUNNING', 'DELAYED', 'BREAKDOWN']);
    for (const event of ['CHECK_IN', 'BREAKDOWN', 'REPLACED', 'CANCEL']) {
      assert.equal(nextState('COMPLETED', event, { delay_min: 0 }), null);
      assert.equal(nextState('CANCELLED', event, { delay_min: 0 }), null);
    }
    assert.deepEqual(Object.keys(STATES).sort(), ['BREAKDOWN', 'CANCELLED', 'COMPLETED', 'DELAYED', 'RUNNING', 'SCHEDULED']);
  });
});

describe('notifier (Observer pattern)', () => {
  test('subscribers of a channel get its events; others do not; unsubscribe works', () => {
    const n = new Notifier();
    const got = [];
    const off = n.subscribe('trip:1', (m) => got.push(m));
    n.subscribe('trip:2', () => assert.fail('wrong channel'));
    n.publish('trip:1', 'trip.location.updated', { trip_id: 1, stop_id: 2 });
    assert.equal(got.length, 1);
    assert.deepEqual([got[0].event, got[0].trip_id, got[0].payload.stop_id], ['trip.location.updated', 1, 2]);
    off();
    n.publish('trip:1', 'x', {});
    assert.equal(got.length, 1);
    assert.equal(n.subscriberCount('trip:1'), 0);
  });

  test('publishTrip reaches the trip channel and the operator; a failing listener does not stop others', () => {
    const n = new Notifier();
    const seen = [];
    n.subscribe('trip:5', () => { throw new Error('broken socket'); });
    n.subscribe('trip:5', (m) => seen.push(`trip ${m.event}`));
    n.subscribe('operator', (m) => seen.push(`operator ${m.event}`));
    const err = console.error;
    console.error = () => {};
    try {
      n.publishTrip(5, 'schedule.changed', { bus_id: 4 });
    } finally {
      console.error = err;
    }
    assert.deepEqual(seen, ['trip schedule.changed', 'operator schedule.changed']);
  });
});

describe('passwords and tokens', () => {
  test('a hashed password verifies; a wrong one or a placeholder does not', async () => {
    const h = await hashPassword('password123');
    assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.notEqual(h, await hashPassword('password123'), 'random salt');
    assert.equal(await verifyPassword('password123', h), true);
    assert.equal(await verifyPassword('password124', h), false);
    assert.equal(await verifyPassword('anything', '!seed-no-login'), false);
  });

  test('a signed token is read back; a forged or garbage token is refused', () => {
    const token = signToken({ user_id: 2, role: 'CONDUCTOR', name: 'Ravi', conductor_id: 1 });
    assert.deepEqual(verifyToken(token), { user_id: 2, role: 'CONDUCTOR', name: 'Ravi', conductor_id: 1 });
    const [h, p, s] = token.split('.');
    const forged = [h, Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'OPERATOR' })).toString('base64url'), s].join('.');
    assert.equal(verifyToken(forged), null);
    assert.equal(verifyToken('garbage'), null);
    assert.equal(verifyToken(undefined), null);
  });
});
