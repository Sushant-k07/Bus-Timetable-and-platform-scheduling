// common.js: shared helpers for the engine demos (npm run demo:e1 ... demo:e4).
// The demos always run against the separate TEST database ("<POSTGRES_DB>_test",
// set up by test/use-test-db.js) and reset it first, so they never touch the
// data you use in the app.

import { globalSetup } from '../../test/global-setup.js';
import * as e2 from '../../src/e2-database/index.js';

// Colours for the terminal (plain text when NO_COLOR is set).
const plain = 'NO_COLOR' in process.env;
const paint = (code) => (s) => (plain ? String(s) : `\x1b[${code}m${s}\x1b[0m`);
export const bold = paint('1');
export const dim = paint('2');
export const green = paint('32');
export const red = paint('31');
export const cyan = paint('36');
export const yellow = paint('33');

// The sample trips run on 20 Nov 2026 (India time).
export const DAY = { from: new Date('2026-11-20T00:00:00+05:30'), to: new Date('2026-11-21T00:00:00+05:30') };

// title: big heading for one engine.
export function title(text) {
  const line = '='.repeat(text.length + 4);
  console.log(`\n${cyan(line)}\n${cyan('  ' + bold(text))}\n${cyan(line)}`);
}

// step: numbered heading for one algorithm or check.
export function step(n, text) {
  console.log(`\n${bold(`${n}. ${text}`)}`);
}

// line / ok / bad / note: one line of output, with a marker.
export const line = (text = '') => console.log(`   ${text}`);
export const ok = (text) => console.log(`   ${green('OK')}  ${text}`);
export const bad = (text) => console.log(`   ${red('NO')}  ${text}`);
export const note = (text) => console.log(`   ${dim(text)}`);

// fmt: '08:00' in India time for a date-time.
export function fmt(value) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(value));
}

// table: prints rows as aligned columns. rows = array of arrays of strings.
export function table(header, rows) {
  const all = [header, ...rows].map((r) => r.map(String));
  const widths = header.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const show = (r) => line(r.map((c, i) => c.padEnd(widths[i])).join('  '));
  line(header.map((h, i) => bold(h.padEnd(widths[i]))).join('  ')); // pad first, then bold
  line(dim(widths.map((w) => '-'.repeat(w)).join('  ')));
  all.slice(1).forEach(show);
}

// prepare: makes sure the test database exists and holds fresh sample data.
// Exits with a clear message when PostgreSQL is not running.
export async function prepare() {
  await globalSetup();
  if (!(await e2.checkConnection())) {
    console.error(red('PostgreSQL is not reachable. Start Docker Desktop and run "docker compose up -d" first.'));
    process.exit(1);
  }
  await e2.resetDatabase(e2.pool);
  note(`Using the test database "${process.env.POSTGRES_DB}" with fresh sample data (your app data is not touched).`);
}

// finish: closes the database pool so the script ends.
export async function finish(summary) {
  if (summary) console.log(`\n${green(bold(summary))}\n`);
  await e2.closePool();
}
