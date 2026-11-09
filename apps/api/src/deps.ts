import type { Queue } from 'bullmq';
import type { RunJob, SubmitJob } from '@pocketcode/shared';
import type { Db } from './db/client';
import type { Config } from './platform/config';
import type { ErrorReporter } from './platform/errorReporter';
import type { Mailer } from './platform/mailer';
import type { Redis } from './platform/redis';

/** Everything route modules may use. Passed explicitly so tests can swap any of it. */
export interface Deps {
  config: Config;
  db: Db;
  redis: Redis;
  mailer: Mailer;
  runQueue: Queue<RunJob>;
  submitQueue: Queue<SubmitJob>;
  /** Unexpected errors (5xx, background jobs). A no-op unless SENTRY_DSN is set. */
  reporter: ErrorReporter;
}
