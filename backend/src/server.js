// server.js: the program you run with "npm start".
// Builds the app (E4, wired to E1-E3), starts listening for HTTP requests,
// and adds the WebSocket endpoints on the same port.

import { createServer } from 'node:http';
import { config } from './config.js';
import { createApp } from './e4-web/app.js';
import { attachWebSocket } from './e4-web/websocket.js';

const app = createApp();
const server = createServer(app);
attachWebSocket(server, app.locals.notifier);

server.listen(config.port, () => {
  console.log(`Backend running at http://localhost:${config.port}`);
  console.log(`Health check:   http://localhost:${config.port}/api/health`);
  console.log(`WebSocket:      ws://localhost:${config.port}/ws/trip/{trip_id}?token=...`);
});
