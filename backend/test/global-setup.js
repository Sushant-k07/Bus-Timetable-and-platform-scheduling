// global-setup.js: runs ONCE before all test files (node --test-global-setup).
// Creates the test database if it does not exist yet. If PostgreSQL is not
// running it only prints a note; the DB tests then skip themselves.

import pg from 'pg';
import { config } from '../src/config.js';

// globalSetup: connect to the built-in "postgres" database and create
// "<POSTGRES_DB>_test" when missing.
// Why: CREATE DATABASE cannot run while connected to the database itself.
export async function globalSetup() {
  const client = new pg.Client({ ...config.db, database: 'postgres', connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
  } catch {
    console.log('# PostgreSQL not reachable: database tests will be skipped.');
    return;
  }
  try {
    // The test runner's parent process (where this hook runs) does not apply
    // "--import ./test/use-test-db.js", so add the "_test" suffix here too.
    const base = config.db.database;
    const name = base.endsWith('_test') ? base : `${base}_test`;
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      console.log(`# Created test database ${name}`);
    }
  } finally {
    await client.end();
  }
}
