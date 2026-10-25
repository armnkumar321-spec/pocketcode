import { z } from 'zod';

const DEV_SALT = 'dev-only-ip-hash-salt-change-me';

const boolString = z.enum(['true', 'false']).transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().default('postgres://pocketcode:pocketcode@127.0.0.1:54320/pocketcode'),
  REDIS_URL: z.string().default('redis://127.0.0.1:63790'),
  /** Origins allowed to make cookie-authenticated mutations (CSRF Origin check). */
  APP_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://localhost:4173')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  /** Base URL used in emailed links. */
  PUBLIC_APP_URL: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: boolString.optional(),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  IP_HASH_SALT: z.string().min(16).default(DEV_SALT),
  TRUST_PROXY: boolString.default(false),
  MAIL_FROM: z.string().default('PocketCode <no-reply@pocketcode.local>'),
  RESEND_API_KEY: z.string().optional(),
  /** Breached-password check via HIBP k-anonymity; off by default in dev/test. */
  HIBP_ENABLED: boolString.default(false),
  QUEUE_PREFIX: z.string().default('pc'),
  /** Run the results worker and sweeper inside the API process (Blueprint §19: API + result worker). */
  RESULTS_WORKER: boolString.default(true),
});

export type Config = Omit<z.infer<typeof envSchema>, 'COOKIE_SECURE'> & { COOKIE_SECURE: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  const config: Config = {
    ...parsed,
    COOKIE_SECURE: parsed.COOKIE_SECURE ?? parsed.NODE_ENV === 'production',
  };
  if (config.NODE_ENV === 'production') {
    const problems = [
      !config.COOKIE_SECURE && 'COOKIE_SECURE must be true',
      config.IP_HASH_SALT === DEV_SALT && 'IP_HASH_SALT must be set',
      !config.RESEND_API_KEY && 'RESEND_API_KEY must be set',
    ].filter(Boolean);
    if (problems.length) throw new Error(`Unsafe production config: ${problems.join('; ')}`);
  }
  return config;
}
