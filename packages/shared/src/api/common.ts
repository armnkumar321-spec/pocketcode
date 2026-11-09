import { z } from 'zod';
import { LANGUAGES, type LanguageId } from '../languages';

export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VERSION_CONFLICT',
  'RATE_LIMITED',
  'QUOTA_EXCEEDED',
  'CSRF_REJECTED',
  'INVALID_CREDENTIALS',
  'INVALID_TOKEN',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * Stable `details.reason` on errors the client explains differently (server messages are English
 * and for logs; the app shows its own localized text keyed by code + reason).
 */
export const ERROR_REASONS = [
  'concurrent', // a run or submission is already in progress
  'guest_hourly',
  'guest_daily',
  'daily', // signed-in daily run or submission quota
  'lockout', // too many failed sign-ins for one account
  'source', // code over 64 KB
  'stdin', // input over 1 MB
  'file', // project file over 256 KB
] as const;
export type ErrorReason = (typeof ERROR_REASONS)[number];

/** Blueprint §9: every error has this one shape. */
export const errorResponseSchema = z
  .object({
    error: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      details: z.unknown().optional(),
    }),
  })
  .meta({ id: 'Error' });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const idSchema = z.uuid();
export const idParams = z.object({ id: idSchema });
export const timestampSchema = z.iso.datetime({ offset: true });

export const languageIdSchema = z.enum(LANGUAGES.map((l) => l.id) as [LanguageId, ...LanguageId[]]);

export const acceptedSchema = z.object({ status: z.literal('accepted') });
