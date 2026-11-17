// E4: Trip Planning, Booking and Workflow Automation Engine (owner: Student D)
//
// app.js builds the Express web application (all REST routes live here or in
// files it imports). It does NOT start listening on a port; server.js does that.
// Why the split: tests can create the app and run it on a random free port.

import express from 'express';
import { checkConnection } from '../e2-database/index.js';

// createApp: builds and returns the Express app with all routes attached.
export function createApp() {
  const app = express();
  app.use(express.json()); // turns JSON request bodies into JavaScript objects

  // GET /api/health: "is the server alive, and can it reach the database?"
  // Always answers 200 if the server itself is running; the "database" field
  // says "up" or "down" so a missing Docker container is easy to spot.
  app.get('/api/health', async (req, res) => {
    const dbUp = await checkConnection();
    res.json({ status: 'ok', database: dbUp ? 'up' : 'down' });
  });

  return app;
}
