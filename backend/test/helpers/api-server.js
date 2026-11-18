// api-server.js: test helper that runs the whole backend (E1-E4, HTTP and
// WebSocket) on a free port, plus small helpers to call it.

import { createServer } from 'node:http';
import WebSocket from 'ws';
import { createApp } from '../../src/e4-web/app.js';
import { attachWebSocket } from '../../src/e4-web/websocket.js';

// startServer: a fresh app (fresh E3 locks / queues / stale filter) on port 0.
// Returns { base, wsBase, notifier, close }.
export async function startServer() {
  const app = createApp();
  const server = createServer(app);
  const wss = attachWebSocket(server, app.locals.notifier);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  return {
    base: `http://localhost:${port}`,
    wsBase: `ws://localhost:${port}`,
    notifier: app.locals.notifier,
    async close() {
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// call: one HTTP request; returns { status, body }.
export async function call(srv, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(srv.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

// login: logs a seed user in (password "password123") and returns the token.
export async function login(srv, email, password = 'password123') {
  const r = await call(srv, 'POST', '/api/auth/login', { body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.token;
}

// waitFor: resolves with the first notifier message on `channel` that
// matches `test`, or rejects after timeoutMs.
export function waitFor(notifier, channel, test, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { unsubscribe(); reject(new Error(`No matching ${channel} event in ${timeoutMs} ms`)); }, timeoutMs);
    const unsubscribe = notifier.subscribe(channel, (m) => {
      if (test(m)) { clearTimeout(timer); unsubscribe(); resolve(m); }
    });
  });
}

// openSocket: connects a WebSocket client. Resolves { ws, messages, next }
// once the server says "subscribed", or rejects with the HTTP status if the
// connection is refused. next(test) waits for a matching message.
export function openSocket(srv, path, token) {
  return new Promise((resolve, reject) => {
    const url = `${srv.wsBase}${path}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];
    ws.on('unexpected-response', (req, res) => reject(Object.assign(new Error('refused'), { status: res.statusCode })));
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      messages.push(m);
      for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
      if (m.event === 'subscribed') {
        resolve({
          ws,
          messages,
          next: (test, timeoutMs = 2000) => new Promise((res2, rej2) => {
            const found = messages.find(test);
            if (found) return res2(found);
            const w = { test, resolve: res2 };
            waiters.push(w);
            setTimeout(() => rej2(new Error('No matching WebSocket message in time')), timeoutMs);
          }),
        });
      }
    });
  });
}
