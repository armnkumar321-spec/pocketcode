import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from './deps';
import { authRoutes } from './modules/auth/routes';
import { executionRoutes } from './modules/execution/routes';
import { problemRoutes } from './modules/problems/routes';
import { projectRoutes } from './modules/projects/routes';
import { syncRoutes } from './modules/sync/routes';
import { userRoutes } from './modules/users/routes';
import { registerClientIp } from './platform/clientIp';
import { registerCsrfGuard } from './platform/csrf';
import { serializeError } from './platform/errorRedaction';
import { registerErrorHandling } from './platform/errors';
import { registerSessions } from './platform/session';

export const API_PREFIX = '/api/v1';

/** stdin (1 MB) + source (64 KB) + JSON overhead. */
const BODY_LIMIT = 1.5 * 1024 * 1024;

export async function buildApp(
  deps: Deps,
  opts: { logger?: boolean | object } = {},
): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    // `opts.logger` (tests) may add a stream or level; the redaction rules always apply.
    logger:
      opts.logger === false
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: ['req.headers.cookie', 'req.headers.authorization'],
            // Database errors carry user data in params/detail (platform/errorRedaction.ts).
            serializers: {
              err: (e) => serializeError(e) as { type: string; message: string; stack: string },
            },
            ...(typeof opts.logger === 'object' ? opts.logger : {}),
          },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: BODY_LIMIT,
    // Fastify's request logs carry method/url/status only; bodies (user code) are never logged.
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // JSON-only bodies (CSRF defence, Blueprint §15): no text/plain or form parsers.
  app.removeContentTypeParser('text/plain');

  registerErrorHandling(app, deps.reporter);
  // The page CSP comes from the web host (apps/web/headers.config.ts). The API serves JSON only, so
  // in production its own responses get a deny-everything policy. Outside production it is off,
  // because the Swagger UI at /api/v1/docs needs inline scripts.
  await app.register(helmet, {
    contentSecurityPolicy:
      config.NODE_ENV === 'production'
        ? {
            useDefaults: false,
            directives: {
              defaultSrc: ["'none'"],
              frameAncestors: ["'none'"],
              baseUri: ["'none'"],
              formAction: ["'none'"],
            },
          }
        : false,
    // Two years, same as the web host. Browsers ignore it over plain http (dev).
    strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true },
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: false,
    redis: deps.redis,
    nameSpace: `${config.QUEUE_PREFIX}:rl:`,
    // Route-level hooks run after the app-level one below, so clientIp is set by then.
    keyGenerator: (request) => request.clientIp,
  });
  registerClientIp(app, config, API_PREFIX);
  registerCsrfGuard(app, config.APP_ORIGINS);
  registerSessions(app, deps.db, config);

  await app.register(swagger, {
    openapi: {
      info: { title: 'PocketCode API', version: '1.0.0' },
      servers: [{ url: '/' }],
      components: {
        securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'pc_session' } },
      },
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });
  if (config.NODE_ENV !== 'production')
    await app.register(swaggerUi, { routePrefix: `${API_PREFIX}/docs` });

  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    '/health',
    { schema: { hide: true, response: { 200: z.object({ status: z.literal('ok') }) } } },
    async () => ({
      status: 'ok' as const,
    }),
  );
  r.get(
    '/ready',
    {
      schema: {
        hide: true,
        response: {
          200: z.object({ db: z.boolean(), redis: z.boolean() }),
          503: z.object({ db: z.boolean(), redis: z.boolean() }),
        },
      },
    },
    async (_request, reply) => {
      const [db, redis] = await Promise.all([
        deps.db.execute(sql`select 1`).then(
          () => true,
          () => false,
        ),
        deps.redis.ping().then(
          (p) => p === 'PONG',
          () => false,
        ),
      ]);
      return reply.status(db && redis ? 200 : 503).send({ db, redis });
    },
  );

  await app.register(
    async (api) => {
      await authRoutes(api, deps);
      await userRoutes(api, deps);
      await projectRoutes(api, deps);
      await executionRoutes(api, deps);
      await problemRoutes(api, deps);
      await syncRoutes(api, deps);
    },
    { prefix: API_PREFIX },
  );

  await app.ready();
  return app;
}
