import { describe, expect, it } from 'vitest';
import { ApiError } from '../data/api';
import { translate } from '../i18n';
import { errorMessage, isChunkLoadError, isOffline } from './errorMessage';

const en = (k: Parameters<typeof translate>[1]) => translate('en', k);
const t = ((k: Parameters<typeof translate>[1], v?: Record<string, string | number>) =>
  translate('en', k, v)) as Parameters<typeof errorMessage>[1];
const err = (status: number, code: ConstructorParameters<typeof ApiError>[1], reason?: string) =>
  new ApiError(status, code, 'English server message', reason ? { reason } : undefined);

describe('errorMessage', () => {
  it('explains each failure in the app’s own words, never the server message', () => {
    const cases: [ApiError, string, ('run' | 'submit')?][] = [
      [err(0, 'NETWORK'), en('err.network')],
      [err(429, 'RATE_LIMITED'), en('err.rateLimited')],
      [err(429, 'RATE_LIMITED', 'lockout'), en('err.lockout')],
      [err(429, 'QUOTA_EXCEEDED', 'concurrent'), en('err.busy'), 'run'],
      [err(429, 'QUOTA_EXCEEDED', 'concurrent'), en('err.busySubmit'), 'submit'],
      [err(429, 'QUOTA_EXCEEDED', 'guest_hourly'), en('err.guestQuota')],
      [err(429, 'QUOTA_EXCEEDED', 'guest_daily'), en('err.guestQuota')],
      [err(429, 'QUOTA_EXCEEDED', 'daily'), en('err.dailyQuota')],
      [err(429, 'QUOTA_EXCEEDED'), en('err.quota')],
      [err(413, 'PAYLOAD_TOO_LARGE', 'source'), en('err.sourceTooLarge')],
      [err(413, 'PAYLOAD_TOO_LARGE', 'stdin'), en('err.stdinTooLarge')],
      [err(401, 'INVALID_CREDENTIALS'), en('err.invalidCredentials')],
      [err(401, 'UNAUTHENTICATED'), en('err.signedOut')],
      [err(403, 'CSRF_REJECTED'), en('err.reload')],
      [err(400, 'VALIDATION_FAILED'), en('err.rejected')],
      [err(500, 'INTERNAL'), en('err.server')],
      [err(502, 'INTERNAL'), en('err.server')],
      [err(403, 'FORBIDDEN'), en('err.server')],
    ];
    for (const [e, expected, ctx] of cases) {
      expect(errorMessage(e, t, ctx), `${e.code} ${JSON.stringify(e.details)}`).toBe(expected);
      expect(errorMessage(e, t, ctx)).not.toContain('English server message');
    }
    expect(errorMessage(new Error('boom'), t)).toBe(en('err.unexpected'));
  });

  it('has Hindi for every message', () => {
    const hi = ((k: Parameters<typeof translate>[1]) => translate('hi', k)) as typeof t;
    expect(errorMessage(err(0, 'NETWORK'), hi)).not.toBe(en('err.network'));
    expect(errorMessage(err(429, 'QUOTA_EXCEEDED', 'guest_hourly'), hi)).toMatch(/साइन इन/);
  });

  it('recognises offline and lost-chunk errors', () => {
    expect(isOffline(err(0, 'NETWORK'))).toBe(true);
    expect(isOffline(err(500, 'INTERNAL'))).toBe(false);
    for (const m of [
      'Failed to fetch dynamically imported module: https://x/assets/a-1.js',
      'Importing a module script failed.',
      'error loading dynamically imported module',
    ])
      expect(isChunkLoadError(new TypeError(m))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });
});
