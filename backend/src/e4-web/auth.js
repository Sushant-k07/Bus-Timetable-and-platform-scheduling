// auth.js (E4): login tokens (JWT) and role-based access control
// (NFR-05, handbook 4.20: "Role-based access after login ... Every API checks
// role and trip assignment").
// After login the client sends  Authorization: Bearer <token>  with every
// request. The token holds the user's id, role, name and conductor_id, signed
// with JWT_SECRET, so the server can trust it without a database lookup.

import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { ApiError } from './errors.js';

// signToken: makes the login token for a user.
export function signToken(user) {
  return jwt.sign(
    { role: user.role, name: user.name, conductor_id: user.conductor_id ?? null },
    config.jwtSecret,
    { subject: String(user.user_id), expiresIn: config.jwtExpiresIn },
  );
}

// verifyToken: returns the logged-in user { user_id, role, name,
// conductor_id } for a valid token, or null for a missing, forged or
// expired one. Used by HTTP requests and WebSocket connections.
export function verifyToken(token) {
  if (!token) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return { user_id: Number(p.sub), role: p.role, name: p.name, conductor_id: p.conductor_id ?? null };
  } catch {
    return null;
  }
}

// readUser: middleware that sets req.user when a valid token is sent; it does
// not refuse anything itself (public routes still work without a token).
export function readUser(req, res, next) {
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  req.user = verifyToken(token);
  next();
}

// requireRole: middleware for protected routes. No valid token -> 401;
// valid token with another role -> 403.
// requireRole() with no roles = any logged-in user.
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw new ApiError(401, 'UNAUTHORIZED', 'Please log in');
    if (roles.length && !roles.includes(req.user.role)) {
      throw new ApiError(403, 'FORBIDDEN', `This action is for ${roles.join(' / ')} only`);
    }
    next();
  };
}

// requireAssignedConductor: a conductor may only work on trips assigned to
// them (handbook 4.20). Throws 403 otherwise.
export function requireAssignedConductor(user, trip) {
  if (user.role !== 'CONDUCTOR' || trip.conductor_id !== user.conductor_id) {
    throw new ApiError(403, 'FORBIDDEN', 'This trip is not assigned to you');
  }
}
