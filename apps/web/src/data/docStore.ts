import type { LanguageId } from '@pocketcode/shared';
import type { Result } from './results';

/**
 * What the editor session edits: a project file or a problem draft. Both live in IndexedDB,
 * each in its own table; the editor never needs to know which (Blueprint §6: features reach
 * data only through repositories).
 */
export interface EditorDoc {
  id: string;
  /** File name, used for highlighting, the run's entry name and error locations. */
  name: string;
  languageId: LanguageId | null;
  content: string;
  cursor: number;
  scrollTop: number;
  updatedAt: number;
}

export interface DocStore {
  get(id: string): Promise<EditorDoc | undefined>;
  saveContent(id: string, content: string, cursor: number, updatedAt?: number): Promise<Result>;
  saveViewState(id: string, cursor: number, scrollTop: number): Promise<void>;
}
