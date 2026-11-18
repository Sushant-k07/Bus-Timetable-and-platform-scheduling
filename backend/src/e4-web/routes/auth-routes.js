// auth-routes.js (E4): login, passenger sign-up, "who am I".
//   POST /api/auth/login     { email, password } -> 200 { token, user }
//   POST /api/auth/register  { name, email, password } -> 201 { token, user } (passengers)
//   GET  /api/auth/me        -> 200 { user }

import { Router } from 'express';
import * as e2 from '../../e2-database/index.js';
import { ApiError, fail } from '../errors.js';
import { signToken, requireRole } from '../auth.js';
import { hashPassword, verifyPassword } from '../passwords.js';
import * as v from '../validate.js';

// publicUser: the user fields a client may see (never the password hash).
const publicUser = (u) => ({ user_id: u.user_id, name: u.name, email: u.email, role: u.role, conductor_id: u.conductor_id ?? null });

// authRoutes: builds the router for /api/auth.
export function authRoutes() {
  const r = Router();

  // login: checks email + password and returns a JWT.
  // The same 401 answer for "no such email" and "wrong password", so the
  // response does not tell an attacker which emails exist. An INACTIVE
  // conductor cannot log in.
  r.post('/login', async (req, res) => {
    const email = v.email(req.body?.email);
    const password = v.text(req.body?.password, 'password', { max: 200 });
    const user = await e2.getUserByEmail(email);
    const ok = user && (await verifyPassword(password, user.password_hash)) && user.conductor_status !== 'INACTIVE';
    if (!ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong email or password');
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  // register: passenger self sign-up. Conductor and operator accounts are
  // created by the operator (POST /api/operator/conductors).
  r.post('/register', async (req, res) => {
    const name = v.text(req.body?.name, 'name', { max: 100 });
    const email = v.email(req.body?.email);
    const password = v.text(req.body?.password, 'password', { max: 200 });
    if (password.length < 8) throw new ApiError(400, 'INVALID_VALUE', 'password must have at least 8 characters', { field: 'password' });
    const created = await e2.createUser({ name, email, role: 'PASSENGER', password_hash: await hashPassword(password) });
    if (!created.ok) throw fail(created);
    res.status(201).json({ token: signToken(created.user), user: publicUser(created.user) });
  });

  // me: the logged-in user's account (also checks that the token still works).
  r.get('/me', requireRole(), async (req, res) => {
    const user = await e2.getUserById(req.user.user_id);
    if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists');
    res.json({ user: publicUser(user) });
  });

  return r;
}
