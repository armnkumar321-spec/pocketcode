import { getLanguage, type LanguageId } from './languages';

export const MAX_FILE_NAME_LENGTH = 100;
export const MAX_PROJECT_NAME_LENGTH = 60;

export type NameError = 'empty' | 'too_long' | 'invalid_chars' | 'reserved';

/** Validates a file or folder name (client and server share this). Returns null when valid. */
export function validateFileName(raw: string): NameError | null {
  const name = raw.trim();
  if (!name) return 'empty';
  if (name.length > MAX_FILE_NAME_LENGTH) return 'too_long';
  if (name === '.' || name === '..') return 'reserved';
  // Path separators, NUL and other control characters never belong in a single path segment.
  // eslint-disable-next-line no-control-regex
  if (/[/\\\u0000-\u001f\u007f]/.test(name)) return 'invalid_chars';
  return null;
}

export function validateProjectName(raw: string): Exclude<NameError, 'reserved'> | null {
  const name = raw.trim();
  if (!name) return 'empty';
  if (name.length > MAX_PROJECT_NAME_LENGTH) return 'too_long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'invalid_chars';
  return null;
}

/** Name of the starter file a new project gets for its language. */
export function defaultFileName(languageId: LanguageId): string {
  return languageId === 'java' ? 'Main.java' : `main.${getLanguage(languageId).fileExt}`;
}
