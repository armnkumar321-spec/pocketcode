import Dexie, { type EntityTable } from 'dexie';
import type { LanguageId } from '@pocketcode/shared';

/**
 * Stage 1 schema: one scratch file per language plus a key/value meta table.
 * Stage 2 adds projects, folders, tabs, drafts and prefs as `version(2)` with a migration.
 */
export interface FileRecord {
  id: string;
  name: string;
  languageId: LanguageId;
  content: string;
  /** Cursor offset, restored on reopen. */
  cursor: number;
  createdAt: number;
  updatedAt: number;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export class PocketDB extends Dexie {
  files!: EntityTable<FileRecord, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;

  constructor(name = 'pocketcode') {
    super(name);
    this.version(1).stores({
      files: 'id, updatedAt',
      meta: 'key',
    });
  }
}

export const db = new PocketDB();
