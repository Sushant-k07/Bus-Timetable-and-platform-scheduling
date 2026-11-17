// E2: Data Integrity and Transaction Consistency Engine (owner: Student B)
//
// E2 owns ALL stored data. Other engines never write SQL themselves; they
// call the functions exported from this file. Planned public interface
// (handbook 4.19), filled in during Phase 2:
//   book_seat(trip_id, seat_no, passenger, channel, conductor_id, client_request_id)
//   commit_schedule(changes[])
//   getSnapshot(route_id, time_window)  (read-only copy of data for E1)
//   plus read queries for search and dashboards (E4)

import pg from 'pg';
import { config } from '../config.js';

// One shared connection pool for the whole backend.
// Why a pool: opening a new database connection for every request is slow;
// a pool keeps a few connections open and lends them out.
export const pool = new pg.Pool({
  ...config.db,
  max: 10,
  connectionTimeoutMillis: 2000, // fail fast if Docker/Postgres is not running
});

// checkConnection: asks the database "SELECT 1" and reports whether it answered.
// Why: used by the /api/health endpoint so we can see at a glance if E2 is reachable.
export async function checkConnection() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

// closePool: closes all database connections.
// Why: tests and a clean server shutdown must release connections, otherwise
// Node keeps running forever waiting on open sockets.
export async function closePool() {
  await pool.end();
}
