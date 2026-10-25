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
