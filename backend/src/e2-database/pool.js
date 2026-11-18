// pool.js (E2): the shared database connection pool and the transaction helper.
// Only files inside e2-database/ import this; other engines go through index.js.

import pg from 'pg';
import { config } from '../config.js';

// One shared connection pool for the whole backend.
// Why a pool: opening a new database connection for every request is slow;
// a pool keeps a few connections open and lends them out.
export const pool = new pg.Pool({
  ...config.db,
  max: 10,
  connectionTimeoutMillis: 2000, // fail fast if PostgreSQL is not running
});

// If an idle connection breaks (e.g. the database restarts), pg emits an
// 'error' event. Without a listener Node would crash the whole server.
pool.on('error', (err) => {
  console.error('PostgreSQL idle connection error:', err.message);
});

// checkConnection: asks the database "SELECT 1" and reports whether it answered.
// Why: used by /api/health and by tests to decide whether to skip DB tests.
export async function checkConnection() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

// closePool: closes all database connections.
// Why: tests and a clean shutdown must release connections, otherwise Node
// keeps running forever waiting on open sockets.
export async function closePool() {
  await pool.end();
}

const ISOLATION_LEVELS = new Set(['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE']);

// withTransaction: runs `work(client)` inside BEGIN ... COMMIT on one
// connection. If anything throws (including COMMIT itself, where deferred
// constraints are checked) it rolls back and re-throws.
// Why: this is the "all-or-nothing" (ACID) rule of E2. A failure never
// leaves half a booking or half a revised schedule in the database.
export async function withTransaction(work, { isolation = 'READ COMMITTED', readOnly = false } = {}) {
  if (!ISOLATION_LEVELS.has(isolation)) throw new Error(`Unknown isolation level: ${isolation}`);
  const client = await pool.connect();
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${isolation}${readOnly ? ' READ ONLY' : ''}`);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {}); // connection may already be broken
    throw err;
  } finally {
    client.release();
  }
}
