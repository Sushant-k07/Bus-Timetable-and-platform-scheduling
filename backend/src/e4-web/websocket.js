// websocket.js (E4): live updates over WebSocket (handbook 4.19, D3).
//   WS /ws/trip/{trip_id}?token=<JWT>      any logged-in user
//   WS /ws/operator/dashboard?token=<JWT>  operator only
// Browsers cannot add an Authorization header to a WebSocket, so the login
// token travels in the query string. If the socket drops, the screens fall
// back to polling GET /api/trips/{id}/status every 10 s.

import { WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';

// How often dead connections are looked for (ping / pong).
const HEARTBEAT_MS = 30_000;

// channelFor: maps a URL path to a notifier channel and the roles allowed,
// or null for an unknown path.
function channelFor(pathname) {
  const trip = /^\/ws\/trip\/(\d+)$/.exec(pathname);
  if (trip) return { channel: `trip:${Number(trip[1])}`, roles: null };
  if (pathname === '/ws/operator/dashboard') return { channel: 'operator', roles: ['OPERATOR'] };
  return null;
}

// refuse: answers a WebSocket upgrade request with a plain HTTP error.
function refuse(socket, status, text) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

// attachWebSocket: adds the two WebSocket endpoints to an HTTP server.
// Each connection subscribes to its channel on the notifier (Observer) and
// is unsubscribed when it closes. Returns the WebSocketServer (to close it).
export function attachWebSocket(server, notifier) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    const target = channelFor(url.pathname);
    if (!target) return refuse(socket, 404, 'Not Found');
    const user = verifyToken(url.searchParams.get('token'));
    if (!user) return refuse(socket, 401, 'Unauthorized');
    if (target.roles && !target.roles.includes(user.role)) return refuse(socket, 403, 'Forbidden');

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      const unsubscribe = notifier.subscribe(target.channel, (message) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
      });
      ws.on('close', unsubscribe);
      ws.on('error', unsubscribe);
      ws.send(JSON.stringify({ event: 'subscribed', trip_id: null, payload: { channel: target.channel }, sent_at: new Date().toISOString() }));
    });
  });

  // Heartbeat: a client that did not answer the last ping is gone.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  timer.unref();
  wss.on('close', () => clearInterval(timer));
  return wss;
}
