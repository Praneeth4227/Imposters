import { createGameServer } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool, migrate } from './db.ts';
import { PgReports } from './reports-pg.ts';
import { startCloudflareTurn } from './turn.ts';
import type { ReportStore } from './reports.ts';

import { Activity } from './activity.ts';

const config = loadConfig();
let activity: Activity | undefined;

let reportStore: ReportStore | undefined;
if (config.databaseUrl) {
  // durable reports: bring the schema up to date (idempotent, one migrator at a time), then use Postgres
  const pool = createPool(config.databaseUrl, { ssl: config.databaseSsl });
  try {
    const applied = await migrate(pool);
    console.log(applied.length ? `database migrations applied: ${applied.join(', ')}` : 'database schema up to date');
  } catch (e) {
    // refuse to start rather than silently losing reports
    console.error('database migration failed:', (e as Error).message);
    process.exit(1);
  }
  if (process.env.GAME_ACTIVITY !== '0') activity = new Activity(pool);
  reportStore = new PgReports(pool, config.reports.retentionDays);
} else {
  console.warn('DATABASE_URL is not set: reports go to a local file, which free hosts wipe on redeploy. Set it before public rooms (see OPERATIONS.md).');
}

const game = createGameServer(config, { reportStore, activity });
startCloudflareTurn(config.turn.cloudflare);
game.http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\nPort ${config.port} is already in use - probably an OLD copy of the game is still running.`);
    console.error('Close that terminal window (or press Ctrl+C in it), then run "npm start" again.');
    console.error('Or run this copy on another port:  PORT=8788 npm start\n');
    process.exit(1);
  }
  throw e;
});

if (!config.allowedOrigins.length) {
  console.warn('ALLOWED_ORIGINS is not set: any website may open game connections. Set it in production (see README).');
}
void game.listen().then((port) => console.log(`IMPOSTER GUYS server on http://localhost:${port} (reports: ${reportStore?.kind ?? 'file'})`));

const stop = () => { void game.close().then(() => reportStore?.close?.()).finally(() => process.exit(0)); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
