import type { ErrorReason } from '@pocketcode/shared/api';
import { ApiError } from '../data/api';
import type { Translate } from '../i18n';

/**
 * What to tell the user about a failed request, in their language. Built from the error code and
 * the server's stable `details.reason`, never from the server's English message (that is for
 * logs). `context` picks wording where one code means different things (a busy run vs a busy
 * submission).
 */
export function errorMessage(
  err: unknown,
  t: Translate,
  context: 'run' | 'submit' | 'other' = 'other',
): string {
  if (!(err instanceof ApiError)) return t('err.unexpected');
  const reason = (err.details as { reason?: ErrorReason } | undefined)?.reason;
  switch (err.code) {
    case 'NETWORK':
      return t('err.network');
    case 'RATE_LIMITED':
      return reason === 'lockout' ? t('err.lockout') : t('err.rateLimited');
    case 'QUOTA_EXCEEDED':
      if (reason === 'concurrent')
        return context === 'submit' ? t('err.busySubmit') : t('err.busy');
      if (reason === 'guest_hourly' || reason === 'guest_daily') return t('err.guestQuota');
      if (reason === 'daily') return t('err.dailyQuota');
      return t('err.quota');
    case 'PAYLOAD_TOO_LARGE':
      if (reason === 'stdin') return t('err.stdinTooLarge');
      if (reason === 'file') return t('error.too_large');
      return t('err.sourceTooLarge');
    case 'INVALID_CREDENTIALS':
      return t('err.invalidCredentials');
    case 'UNAUTHENTICATED':
      return t('err.signedOut');
    case 'CSRF_REJECTED':
    case 'UNSUPPORTED_MEDIA_TYPE':
      return t('err.reload');
    case 'VALIDATION_FAILED':
      return t('err.rejected');
    case 'INVALID_TOKEN':
      return t('auth.invalidLink');
    default:
      return t('err.server');
  }
}

/** True for "no connection" (offline, or the request never reached a server). */
export const isOffline = (err: unknown) => err instanceof ApiError && err.code === 'NETWORK';

/** A lazy chunk that is gone (a deploy replaced it) or could not be fetched (offline). */
const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;
export const isChunkLoadError = (error: unknown) =>
  error instanceof Error && CHUNK_ERROR.test(error.message);
