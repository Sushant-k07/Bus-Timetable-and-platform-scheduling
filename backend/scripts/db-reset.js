// db-reset.js: rebuilds the development database from db/migrations and
// loads db/seed. Run with:  cd backend && npm run db:reset
// WARNING: deletes all data in the database named by POSTGRES_DB in .env.
// Pass --no-seed to create empty tables only.

import { pool, resetDatabase, closePool } from '../src/e2-database/index.js';
import { config } from '../src/config.js';

// main: runs the reset and prints which files were applied.
// Why a separate script: the server itself never deletes data on start-up.
async function main() {
  const seed = !process.argv.includes('--no-seed');
  console.log(`Resetting database "${config.db.database}" on ${config.db.host}:${config.db.port} ...`);
  const files = await resetDatabase(pool, { seed });
  for (const f of files) console.log('  applied', f);
  console.log('Done.');
}

main()
  .catch((err) => {
    console.error('Reset failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);
