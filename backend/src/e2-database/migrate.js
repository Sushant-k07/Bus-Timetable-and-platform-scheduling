// migrate.js (E2): builds the database from the SQL files in db/.
// Runs every file in db/migrations (then db/seed) in name order.

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_DIR = fileURLToPath(new URL('../../../db/', import.meta.url));

// sqlFilesIn: lists the .sql files of one db/ sub-folder, sorted by name
// (001_..., 002_..., so the order is predictable).
async function sqlFilesIn(folder) {
  const names = (await readdir(join(DB_DIR, folder))).filter((n) => n.endsWith('.sql')).sort();
  return names.map((n) => join(DB_DIR, folder, n));
}

// resetDatabase: deletes EVERYTHING in the "public" schema and recreates it
// from the migration files, then loads sample data if seed = true.
// Why one transaction: if any file has an error, nothing changes and the old
// database is left as it was.
// `pool` is a pg.Pool connected to the database to rebuild.
export async function resetDatabase(pool, { seed = true } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    const files = [...(await sqlFilesIn('migrations')), ...(seed ? await sqlFilesIn('seed') : [])];
    for (const file of files) {
      try {
        await client.query(await readFile(file, 'utf8'));
      } catch (err) {
        err.message = `${file}: ${err.message}`;
        throw err;
      }
    }
    await client.query('COMMIT');
    return files;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
