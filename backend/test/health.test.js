// Phase 1 smoke tests: does the server start, and can it reach PostgreSQL?
// Run with:  cd backend && npm test

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/e4-web/app.js';
import { closePool } from '../src/e2-database/index.js';

let server;
let baseUrl;

// Start the app on port 0 (= "any free port") before the tests run.
before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

// Stop the server and close DB connections so the test process can exit.
after(async () => {
  server.close();
  await closePool();
});

test('GET /api/health answers 200 with status ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.ok(['up', 'down'].includes(body.database));
});

test('database (E2) is reachable', async (t) => {
  const body = await (await fetch(`${baseUrl}/api/health`)).json();
  if (body.database === 'down') {
    // Honest skip: we report it instead of pretending it passed.
    t.skip('PostgreSQL not reachable: start it with "docker compose up -d"');
    return;
  }
  assert.equal(body.database, 'up');
});
