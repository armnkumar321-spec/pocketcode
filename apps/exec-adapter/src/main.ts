import { z } from 'zod';
import { redisConnectionOptions } from '@pocketcode/shared';
import { DockerSandboxProvider } from './docker/dockerProvider';
import { Judge0Provider } from './judge0/judge0Provider';
import type { ExecutionProvider } from './provider';
import { createRunWorker } from './worker';

const env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    REDIS_URL: z.string().default('redis://127.0.0.1:63790'),
    QUEUE_PREFIX: z.string().default('pc'),
    /** ADR 0002: docker locally, judge0 on the isolated VM. */
    EXECUTION_PROVIDER: z.enum(['docker', 'judge0']).default('docker'),
    JUDGE0_URL: z.string().optional(),
    JUDGE0_AUTH_TOKEN: z.string().optional(),
    /** Blueprint §10: start at vCPU − 1 Judge0 workers; 2 is plenty for a laptop. */
    CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  })
  .parse(process.env);

function makeProvider(): ExecutionProvider {
  if (env.EXECUTION_PROVIDER === 'judge0') {
    if (!env.JUDGE0_URL) throw new Error('JUDGE0_URL is required with EXECUTION_PROVIDER=judge0');
    return new Judge0Provider(env.JUDGE0_URL, env.JUDGE0_AUTH_TOKEN);
  }
  return new DockerSandboxProvider(env.NODE_ENV);
}

const provider = makeProvider();
if (!(await provider.health())) {
  console.error(
    provider.name === 'docker-sandbox'
      ? 'Sandbox images missing or Docker not running. Run: pnpm --filter @pocketcode/exec-adapter images:pull'
      : 'Judge0 is not reachable.',
  );
  process.exit(1);
}

const runner = createRunWorker({
  provider,
  connection: redisConnectionOptions(env.REDIS_URL),
  prefix: env.QUEUE_PREFIX,
  concurrency: env.CONCURRENCY,
  log: (msg, extra) => console.info(JSON.stringify({ msg, ...extra })),
});
console.info(
  JSON.stringify({
    msg: 'exec-adapter ready',
    provider: provider.name,
    concurrency: env.CONCURRENCY,
  }),
);

const shutdown = async () => {
  await runner.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
