// accounts.js (E2): login accounts (users) and conductor profiles.
// Passwords arrive already hashed (E4 hashes them); E2 only stores them.

import { pool, withTransaction } from './pool.js';
import { mapDbError } from './errors.js';

// getUserByEmail: the account for a login attempt, including the password
// hash and, for conductors, their conductor_id. null if no such email.
// Emails are compared case-insensitively ("Ravi@Bus.local" = "ravi@bus.local").
export async function getUserByEmail(email) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.name, u.email, u.role, u.password_hash,
            c.conductor_id, c.status AS conductor_status
       FROM users u LEFT JOIN conductors c ON c.user_id = u.user_id
      WHERE lower(u.email) = lower($1)`,
    [email],
  );
  return rows[0] ?? null;
}

// getUserById: public account data (no password hash), or null.
export async function getUserById(user_id) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.name, u.email, u.role, c.conductor_id
       FROM users u LEFT JOIN conductors c ON c.user_id = u.user_id
      WHERE u.user_id = $1`,
    [user_id],
  );
  return rows[0] ?? null;
}

// createUser: stores a new account. For role CONDUCTOR the conductor profile
// is created in the same transaction (a conductor login without a profile
// could not be assigned to trips).
// Returns { ok: true, user } or { ok: false, error } (EMAIL_TAKEN, INVALID_VALUE).
export async function createUser({ name, email, role, password_hash }) {
  try {
    const user = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (name, email, role, password_hash) VALUES ($1, lower($2), $3, $4)
         RETURNING user_id, name, email, role`,
        [name, email, role, password_hash],
      );
      const u = rows[0];
      if (role === 'CONDUCTOR') {
        const c = await client.query('INSERT INTO conductors (user_id) VALUES ($1) RETURNING conductor_id', [u.user_id]);
        u.conductor_id = c.rows[0].conductor_id;
      } else {
        u.conductor_id = null;
      }
      return u;
    });
    return { ok: true, user };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// listConductors: all conductor profiles with their names, for the operator's
// conductor-trip assignment screen.
export async function listConductors() {
  const { rows } = await pool.query(
    `SELECT c.conductor_id, c.status, u.user_id, u.name, u.email
       FROM conductors c JOIN users u ON u.user_id = c.user_id
      ORDER BY c.conductor_id`,
  );
  return rows;
}

// setConductorStatus: ACTIVE / INACTIVE. Returns the row or null.
export async function setConductorStatus(conductor_id, status) {
  try {
    const { rows } = await pool.query(
      'UPDATE conductors SET status = $2 WHERE conductor_id = $1 RETURNING conductor_id, status',
      [conductor_id, status],
    );
    return rows[0] ? { ok: true, ...rows[0] } : { ok: false, error: 'NOT_FOUND' };
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}
