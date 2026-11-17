// server.js: the program you run with "npm start".
// It builds the app (E4) and starts listening for HTTP requests.

import { config } from './config.js';
import { createApp } from './e4-web/app.js';

const app = createApp();

app.listen(config.port, () => {
  console.log(`Backend running at http://localhost:${config.port}`);
  console.log(`Health check:   http://localhost:${config.port}/api/health`);
});
