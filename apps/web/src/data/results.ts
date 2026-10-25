import type { NameError } from '@pocketcode/shared';

export type RepoError = NameError | 'name_taken' | 'missing' | 'too_large' | 'not_a_folder';

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: RepoError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: RepoError): { ok: false; error: RepoError } => ({ ok: false, error });
