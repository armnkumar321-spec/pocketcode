import { buildApp } from './app';
import { runMigrations } from './db/migrate';
import { startResultsWorker, sweepRuns } from './modules/execution/resultsWorker';
import { syncLanguages } from './modules/execution/languages';
import { loadConfig } from './platform/config';
import { createRuntime } from './runtime';

const SWEEP_EVERY_MS = 60_000;

const config = loadConfig();
// Production runs migrations as a separate deploy step (Blueprint §19); dev applies them on boot.
if (config.NODE_ENV !== 'production') await runMigrations(config.DATABASE_URL);

const runtime = createRuntime(config);
const { deps } = runtime;
await syncLanguages(deps.db);
const app = await buildApp(deps);

const worker = config.RESULTS_WORKER
  ? startResultsWorker(deps.db, deps.redis, runtime.connection, config.QUEUE_PREFIX)
  : null;
const sweeper = setInterval(() => {
  sweepRuns(deps.db, deps.redis).then(
    (r) => (r.stale || r.purged) && app.log.info(r, 'swept runs'),
    (err: unknown) => app.log.error({ err }, 'sweep failed'),
  );
}, SWEEP_EVERY_MS);

await app.listen({ host: config.HOST, port: config.PORT });

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  clearInterval(sweeper);
  await app.close();
  await worker?.close();
  await runtime.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
