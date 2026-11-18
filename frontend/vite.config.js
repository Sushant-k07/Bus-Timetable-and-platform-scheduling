// Vite = the tool that serves and builds the React app.
// The "proxy" forwards any /api request from the browser (port 5173) to the
// backend (port 4000). Why: the browser then sees one address, so we avoid
// CORS setup and the frontend code can simply call fetch('/api/...').

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      // live updates: WebSocket connections are forwarded too
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
  },
});
