import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import type { ErrorCode, ErrorReason, ErrorResponse } from '@pocketcode/shared/api';
import type { ErrorReporter } from './errorReporter';

export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const errors = {
  notFound: () => new AppError(404, 'NOT_FOUND', 'Not found'),
  unauthenticated: () => new AppError(401, 'UNAUTHENTICATED', 'Sign in required'),
  forbidden: (message = 'Not allowed') => new AppError(403, 'FORBIDDEN', message),
  conflict: (message: string, details?: unknown) => new AppError(409, 'CONFLICT', message, details),
  validation: (message: string, details?: unknown) =>
    new AppError(400, 'VALIDATION_FAILED', message, details),
  tooLarge: (message: string, reason?: ErrorReason) =>
    new AppError(413, 'PAYLOAD_TOO_LARGE', message, reason ? { reason } : undefined),
  quota: (message: string, details?: unknown) =>
    new AppError(429, 'QUOTA_EXCEEDED', message, details),
  rateLimited: (message = 'Too many requests, slow down', reason?: ErrorReason) =>
    new AppError(429, 'RATE_LIMITED', message, reason ? { reason } : undefined),
};

/**
 * Postgres unique_violation (23505) → 409 instead of 500. Drizzle wraps driver errors in a
 * DrizzleQueryError, so the code is looked up along the `cause` chain.
 */
export function isUniqueViolation(err: unknown): boolean {
  for (let e = err; typeof e === 'object' && e !== null; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

const body = (code: ErrorCode, message: string, details?: unknown): ErrorResponse => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

/** One error shape everywhere (Blueprint §9). Internal details never leave the server. */
export function registerErrorHandling(app: FastifyInstance, reporter: ErrorReporter): void {
  // Route pattern and request id only: the URL can carry tokens, the body carries user code.
  const report = (err: unknown, request: FastifyRequest) =>
    reporter.capture(err, {
      route: request.routeOptions.url,
      method: request.method,
      requestId: request.id,
    });
  app.setErrorHandler((err: FastifyError | AppError, request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send(body(err.code, err.message, err.details));
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(400).send(
        body(
          'VALIDATION_FAILED',
          'Request is invalid',
          err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
        ),
      );
    }
    if (isResponseSerializationError(err)) {
      request.log.error({ err }, 'response did not match its schema');
      report(err, request);
      return reply.status(500).send(body('INTERNAL', 'Something went wrong'));
    }
    const status = err.statusCode ?? 500;
    if (status === 429)
      return reply.status(429).send(body('RATE_LIMITED', 'Too many requests, slow down'));
    if (status === 413)
      return reply.status(413).send(body('PAYLOAD_TOO_LARGE', 'Request body is too large'));
    if (status === 415) return reply.status(415).send(body('UNSUPPORTED_MEDIA_TYPE', 'Send JSON'));
    if (status === 400)
      return reply.status(400).send(body('VALIDATION_FAILED', 'Request is invalid'));
    if (status === 404) return reply.status(404).send(body('NOT_FOUND', 'Not found'));
    request.log.error({ err }, 'unhandled error');
    report(err, request);
    return reply.status(500).send(body('INTERNAL', 'Something went wrong'));
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send(body('NOT_FOUND', 'Not found')),
  );
}
