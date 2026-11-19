// live.js: live updates with a fallback (handbook 4.17: "WebSocket down:
// polling fallback"; S4: poll GET /api/trips/{id}/status every 10 s).
// Opens the WebSocket; while it is not connected, calls `poll` every 10 s
// and tries to reconnect every 5 s.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getToken } from '../api/client.js';

export const POLL_MS = 10_000;
const RECONNECT_MS = 5_000;

// connectLive: opens `path` (e.g. '/ws/trip/1') and keeps it alive.
//   onMessage(message)  each { event, trip_id, payload } from the server
//   poll()              called every 10 s while the socket is down
//   onMode(mode)        'live' | 'polling'
// Returns a function that stops everything.
export function connectLive(path, { onMessage, poll, onMode }) {
  let ws = null;
  let stopped = false;
  let pollTimer = null;
  let retryTimer = null;

  const startPolling = () => {
    onMode?.('polling');
    if (!pollTimer && poll) pollTimer = setInterval(poll, POLL_MS);
  };
  const stopPolling = () => {
    clearInterval(pollTimer);
    pollTimer = null;
  };

  // open: one connection attempt; on close, poll and retry later.
  const open = () => {
    if (stopped) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}${path}?token=${encodeURIComponent(getToken() ?? '')}`);
    ws.onopen = () => {
      stopPolling();
      onMode?.('live');
      poll?.(); // catch up on anything missed while disconnected
    };
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.event !== 'subscribed') onMessage?.(m);
      } catch { /* ignore malformed message */ }
    };
    ws.onclose = () => {
      if (stopped) return;
      startPolling();
      retryTimer = setTimeout(open, RECONNECT_MS);
    };
  };

  startPolling();
  open();
  return () => {
    stopped = true;
    stopPolling();
    clearTimeout(retryTimer);
    ws?.close();
  };
}

// Connection summary for the header dot: each open live view reports its
// mode here. 'live' when every view is on WebSocket, 'polling' when any is
// on the 10 s fallback, null when no live view is open.
const modes = new Map();
const listeners = new Set();
let summary = null;
function report(key, mode) {
  if (mode === null) modes.delete(key); else modes.set(key, mode);
  const values = [...modes.values()];
  summary = values.length === 0 ? null : values.includes('polling') ? 'polling' : 'live';
  listeners.forEach((fn) => fn());
}

// useConnectionMode: the summary above, re-rendering when it changes.
export function useConnectionMode() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => summary);
}

// useLive: React hook around connectLive. Returns the current mode.
// The latest onMessage / poll are used without reconnecting on every render.
export function useLive(path, { onMessage, poll }) {
  const [mode, setMode] = useState('polling');
  const handlers = useRef({ onMessage, poll });
  handlers.current = { onMessage, poll };
  useEffect(() => {
    if (!path) return undefined;
    const key = Symbol(path);
    const stop = connectLive(path, {
      onMessage: (m) => handlers.current.onMessage?.(m),
      poll: () => handlers.current.poll?.(),
      onMode: (m) => { setMode(m); report(key, m); },
    });
    return () => { stop(); report(key, null); };
  }, [path]);
  return mode;
}
