import { Queue, type ConnectionOptions } from 'bullmq';
import { QUEUES, type RunJob } from '@pocketcode/shared';
import { createDb } from './db/client';
import type { Deps } from './deps';
import type { Config } from './platform/config';
import { MemoryMailer, ResendMailer, type Mailer } from './platform/mailer';
import { createRedis } from './platform/redis';

/** BullMQ connection options from a redis:// URL (BullMQ opens its own connections). */
export function bullConnection(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

/** Real dependencies for a process; `close()` releases every connection. */
export function createRuntime(config: Config, mailer?: Mailer) {
  const { db, sql } = createDb(config.DATABASE_URL);
  const redis = createRedis(config.REDIS_URL);
  const connection = bullConnection(config.REDIS_URL);
  const runQueue = new Queue<RunJob>(QUEUES.runs, {
    connection,
    prefix: config.QUEUE_PREFIX,
    defaultJobOptions: {
      // Retry only infrastructure failures (the worker reports user errors as results).
      attempts: 2,
      backoff: { type: 'fixed', delay: 500 },
      removeOnComplete: 1000,
      removeOnFail: 1000,
    },
  });
  const deps: Deps = {
    config,
    db,
    redis,
    mailer:
      mailer ??
      (config.RESEND_API_KEY
        ? new ResendMailer(config.RESEND_API_KEY, config.MAIL_FROM)
        : new MemoryMailer()),
    runQueue,
  };
  return {
    deps,
    connection,
    async close() {
      await runQueue.close();
      redis.disconnect();
      await sql.end({ timeout: 5 });
    },
  };
}
