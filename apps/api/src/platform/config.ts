import { z } from 'zod';

const DEV_SALT = 'dev-only-ip-hash-salt-change-me';

const boolString = z.enum(['true', 'false']).transform((v) => v === 'true');

/**
 * Which proxies may set the client address via X-Forwarded-For (Fastify `trustProxy`). Per-IP rate
 * limits and guest quotas key on the result, so this is a security setting.
 * - `false`: no proxy; the socket address is the client (dev).
 * - A comma list of proxy addresses/CIDRs: the client is the first address, walking back from the
 *   socket, that is not one of them. With Cloudflare Tunnel on the API host that is `127.0.0.1`;
 *   behind an internal load balancer, its subnet.
 * - `true`: every hop is trusted, so the client is the left-most entry, which the client writes
 *   itself. Only for tests that fake client IPs; refused in production.
 * Hop counts are not accepted: Fastify ignores them (fail closed), because a count cannot tell a
 * proxy from a client that connects directly and sends extra hops.
 */
const trustProxy = z
  .string()
  .transform((v): boolean | string[] => {
    const s = v.trim();
    if (s === 'true' || s === 'false') return s === 'true';
    return s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  })
  .refine(
    (v) => !Array.isArray(v) || (v.length > 0 && v.every((x) => /[.:]/.test(x))),
    'TRUST_PROXY must be true, false, or proxy addresses/CIDRs (hop counts are not supported)',
  );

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
  TRUST_PROXY: trustProxy.default(false),
  MAIL_FROM: z.string().default('PocketCode <no-reply@pocketcode.local>'),
  RESEND_API_KEY: z.string().optional(),
  /** Breached-password check via HIBP k-anonymity; off by default in dev/test. */
  HIBP_ENABLED: boolString.default(false),
  QUEUE_PREFIX: z.string().default('pc'),
  /**
   * Shared with the Cloudflare Pages Function that proxies /api (ADR 0003). When set, /api only
   * answers requests carrying it, and the client IP comes from the function. Required in production.
   */
  EDGE_PROXY_SECRET: z.string().min(32).optional(),
  /** Error reporting (Blueprint §19). Unset = off. */
  SENTRY_DSN: z.url().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  /** Release name for reports; the image sets it to the commit SHA. */
  RELEASE: z.string().default('dev'),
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
      !config.EDGE_PROXY_SECRET && 'EDGE_PROXY_SECRET must be set (32+ characters)',
      config.TRUST_PROXY === true &&
        'TRUST_PROXY=true lets clients pick their own IP (X-Forwarded-For); list the proxy addresses/CIDRs',
    ].filter(Boolean);
    if (problems.length) throw new Error(`Unsafe production config: ${problems.join('; ')}`);
  }
  return config;
}
