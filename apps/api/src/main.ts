import { buildApp } from './app';
import { runMigrations } from './db/migrate';
import { executionFailure, startResultsWorker, sweepRuns } from './modules/execution/resultsWorker';
import { syncLanguages } from './modules/execution/languages';
import { purgeTombstones } from './modules/sync/service';
import { SYNC } from '@pocketcode/shared';
import { loadConfig } from './platform/config';
import { createErrorReporter } from './platform/errorReporter';
import { createRuntime } from './runtime';

const SWEEP_EVERY_MS = 60_000;

const config = loadConfig();
// Production runs migrations as a separate deploy step (Blueprint §19); dev applies them on boot.
if (config.NODE_ENV !== 'production') await runMigrations(config.DATABASE_URL);

const runtime = createRuntime(config);
const { deps } = runtime;
deps.reporter = await createErrorReporter(config);
await syncLanguages(deps.db);
const app = await buildApp(deps);

const worker = config.RESULTS_WORKER
  ? startResultsWorker(deps.db, deps.redis, runtime.connection, config.QUEUE_PREFIX)
  : null;
worker?.on('failed', (_job, err) => deps.reporter.capture(err, { task: 'results-worker' }));
worker?.on('completed', (job) => {
  const failure = executionFailure(job.data);
  if (failure) deps.reporter.capture(new Error(failure.message), failure.context);
});
const sweeper = setInterval(() => {
  sweepRuns(deps.db, deps.redis).then(
    (r) => {
      if (r.stale || r.purged) app.log.info(r, 'swept runs');
      // Runs that never got a result: the exec-adapter or its queue is down.
      if (r.stale)
        deps.reporter.capture(new Error(`${r.stale} runs timed out without a result`), {
          task: 'run-sweeper',
        });
    },
    (err: unknown) => {
      app.log.error({ err }, 'sweep failed');
      deps.reporter.capture(err, { task: 'run-sweeper' });
    },
  );
}, SWEEP_EVERY_MS);
const purgeTombstonesNow = () =>
  purgeTombstones(deps.db, new Date(Date.now() - SYNC.tombstoneTtlMs)).then(
    (r) => (r.projects || r.files) && app.log.info(r, 'purged tombstones'),
    (err: unknown) => {
      app.log.error({ err }, 'tombstone purge failed');
      deps.reporter.capture(err, { task: 'tombstone-purge' });
    },
  );
const tombstoneSweeper = setInterval(() => void purgeTombstonesNow(), 60 * 60_000);
void purgeTombstonesNow();

await app.listen({ host: config.HOST, port: config.PORT });

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  clearInterval(sweeper);
  clearInterval(tombstoneSweeper);
  await app.close();
  await worker?.close();
  await runtime.close();
  await deps.reporter.flush();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
