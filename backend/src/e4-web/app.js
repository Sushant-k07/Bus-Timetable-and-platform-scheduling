// E4: Trip Planning, Booking and Workflow Automation Engine (owner: Goutham R)
//
// app.js builds the Express web application with all REST routes. It does
// NOT listen on a port; server.js does that (and adds the WebSocket).
// Why the split: tests can create the app and run it on a random free port.
//
// Wiring of the engines (handbook 4.12):
//   E4 -> E3   bookings, check-ins, feedback, approvals, trip-state writes
//   E3 -> E1   solve(), built by createSolver from E2's snapshot (E2 -> E1)
//   E4 -> E2   read-only queries; master data and accounts (decision D20)

import express from 'express';
import * as e2 from '../e2-database/index.js';
import { createConcurrencyEngine } from '../e3-concurrency/index.js';
import { createSolver } from '../e1-scheduling/index.js';
import { Notifier } from './notifier.js';
import { readUser } from './auth.js';
import { errorHandler, notFound } from './errors.js';
import { authRoutes } from './routes/auth-routes.js';
import { tripRoutes } from './routes/trip-routes.js';
import { passengerRoutes } from './routes/passenger-routes.js';
import { operatorRoutes } from './routes/operator-routes.js';

// createEngines: one E3 instance connected to the real E1 and E2, and one
// notifier. Kept separate so the server and tests share the same pieces.
export function createEngines() {
  const solve = createSolver({ getTrip: e2.getTrip, getSnapshot: e2.getSnapshot });
  return { e3: createConcurrencyEngine({ solve }), notifier: new Notifier() };
}

// createApp: builds and returns the Express app with all routes attached.
export function createApp({ e3, notifier } = createEngines()) {
  const app = express();
  app.use(express.json({ limit: '100kb' })); // JSON request bodies -> objects
  app.use(readUser); // sets req.user from the login token, if any

  // GET /api/health: "is the server alive, and can it reach the database?"
  // Always answers 200 if the server itself is running; the "database" field
  // says "up" or "down" so a missing Docker container is easy to spot.
  app.get('/api/health', async (req, res) => {
    const dbUp = await e2.checkConnection();
    res.json({ status: 'ok', database: dbUp ? 'up' : 'down' });
  });

  app.use('/api/auth', authRoutes());
  app.use('/api/trips', tripRoutes({ e3, notifier }));
  app.use('/api', passengerRoutes({ e3, notifier }));
  app.use('/api', operatorRoutes({ e3, notifier }));

  app.use('/api', notFound);
  app.use(errorHandler);
  app.locals.e3 = e3;
  app.locals.notifier = notifier;
  return app;
}
