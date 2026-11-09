import { redactErrorText } from '@pocketcode/shared';

/**
 * Log serializer for errors (Blueprint §15: log ids, never content).
 *
 * Database errors carry user data: Drizzle puts the query parameters (file content, stdin, emails)
 * in its message and in `params`; Postgres errors put row values in `detail` and `where`
 * ("Key (email)=(a@b.c) already exists"). This keeps type, message without values, stack, code
 * and the SQL text (placeholders only), and follows `cause` a few levels.
 */
const DROP = new Set([
  'params',
  'parameters',
  'args',
  'detail',
  'where',
  'types',
  'internal_query',
]);

export function serializeError(err: unknown, depth = 0): unknown {
  if (!(err instanceof Error)) return err;
  const out: Record<string, unknown> = {
    type: err.constructor.name,
    message: redactErrorText(err.message),
    stack: err.stack ? redactErrorText(err.stack) : undefined,
  };
  for (const [k, v] of Object.entries(err)) {
    if (DROP.has(k) || k === 'cause' || k in out) continue;
    out[k] = typeof v === 'string' ? redactErrorText(v) : v;
  }
  if (err.cause !== undefined && depth < 4) out.cause = serializeError(err.cause, depth + 1);
  return out;
}

/** The same rules for errors handed to the error reporter: a sanitised copy, same stack. */
export function redactError(err: unknown, depth = 0): unknown {
  if (!(err instanceof Error)) return err;
  const copy = new Error(redactErrorText(err.message));
  copy.name = err.name;
  if (err.stack) copy.stack = redactErrorText(err.stack);
  if (err.cause !== undefined && depth < 4) copy.cause = redactError(err.cause, depth + 1);
  return copy;
}
