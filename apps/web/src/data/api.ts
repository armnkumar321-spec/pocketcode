// Types only: the zod schemas stay on the server and out of the web bundle.
import type {
  CreateRunBody,
  ErrorCode,
  ErrorResponse,
  LoginBody,
  Me,
  Run,
  SignupBody,
} from '@pocketcode/shared/api';
import { metaRepo } from './metaRepo';

const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/**
 * The only way features talk to the server (Blueprint §6). Same-origin JSON with the session
 * cookie; every failure becomes an ApiError carrying the server's error code.
 */
async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No connection');
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (json as ErrorResponse | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'INTERNAL',
      err?.message ?? `Request failed (${res.status})`,
      err?.details,
    );
  }
  return json as T;
}

/** Guests are identified by a per-device id for run quotas (Blueprint §9). */
const deviceHeaders = async () => ({ 'x-device-id': await metaRepo.getDeviceId() });

export const api = {
  me: () => request<Me>('GET', '/me'),
  signup: (body: SignupBody) => request<{ status: 'accepted' }>('POST', '/auth/signup', body),
  login: (body: LoginBody) => request<Me>('POST', '/auth/login', body),
  logout: () => request<void>('POST', '/auth/logout', {}),
  verifyEmail: (token: string) => request<void>('POST', '/auth/verify-email', { token }),
  forgotPassword: (email: string) =>
    request<{ status: 'accepted' }>('POST', '/auth/password/forgot', { email }),
  resetPassword: (token: string, password: string) =>
    request<void>('POST', '/auth/password/reset', { token, password }),

  createRun: async (body: CreateRunBody) =>
    request<{ id: string; status: 'queued'; pollAfterMs: number }>(
      'POST',
      '/runs',
      body,
      await deviceHeaders(),
    ),
  getRun: async (id: string) =>
    request<Run>('GET', `/runs/${encodeURIComponent(id)}`, undefined, await deviceHeaders()),
};

export type { Me, Run };
