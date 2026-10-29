import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { v7 as uuidv7 } from 'uuid';
import { isLanguageId, type LanguageId } from '@pocketcode/shared';

/** Local schema (Blueprint §14). The device is authoritative; the server is a sync peer. */
export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  defaultLanguage: LanguageId;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  localVersion: number;
  serverVersion: number | null;
  /** 1 when changed since the last sync (v3). */
  dirty: 0 | 1;
  /** Account the project syncs with; null = this device only (made while signed out). */
  ownerId: string | null;
}

export type FileKind = 'file' | 'folder';

export interface FileRecord {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  kind: FileKind;
  /** null for folders and files with an unknown extension (edited as plain text). */
  languageId: LanguageId | null;
  content: string;
  contentSize: number;
  /** Cursor offset and scroll position, restored on reopen. */
  cursor: number;
  scrollTop: number;
  localVersion: number;
  serverVersion: number | null;
  /** 1 when changed since the last sync (numbers, because IndexedDB cannot index booleans). */
  dirty: 0 | 1;
  /**
   * Bumped each time a pull writes server content into the row. The editor saves with the value it
   * loaded, so a save based on older text becomes a conflict instead of overwriting (v3).
   */
  remoteRev?: number;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** The server's copy of a file that conflicts with this device's copy (Blueprint §14). */
export interface ConflictRecord {
  fileId: string;
  projectId: string;
  theirs: {
    name: string;
    parentId: string | null;
    content: string;
    deleted: boolean;
    version: number;
    updatedAt: number;
  };
  detectedAt: number;
}

/** Open editor tabs per project, persisted so they survive reloads. */
export interface TabRecord {
  fileId: string;
  projectId: string;
  order: number;
  lastActiveAt: number;
}

/** Problem-linked code per problem + language (used from Stage 4). */
export interface DraftRecord {
  key: string;
  problemSlug: string;
  languageId: LanguageId;
  content: string;
  /** Cursor and scroll, restored on reopen (added in Stage 4; absent on older rows). */
  cursor?: number;
  scrollTop?: number;
  updatedAt: number;
}

export interface PrefsRecord {
  id: 'local';
  value: unknown;
  updatedAt: number;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export const SCRATCH_PROJECT_NAME = 'Scratch';

export class PocketDB extends Dexie {
  projects!: EntityTable<ProjectRecord, 'id'>;
  files!: EntityTable<FileRecord, 'id'>;
  tabs!: EntityTable<TabRecord, 'fileId'>;
  drafts!: EntityTable<DraftRecord, 'key'>;
  prefs!: EntityTable<PrefsRecord, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;
  conflicts!: EntityTable<ConflictRecord, 'fileId'>;

  constructor(name = 'pocketcode') {
    super(name);
    // v1 (Stage 1): one scratch file per language.
    this.version(1).stores({
      files: 'id, updatedAt',
      meta: 'key',
    });
    // v2 (Stage 2): projects, folders, tabs, drafts, prefs.
    this.version(2)
      .stores({
        projects: 'id, updatedAt',
        files: 'id, projectId, updatedAt, dirty',
        tabs: 'fileId, projectId',
        drafts: 'key',
        prefs: 'id',
        meta: 'key',
      })
      .upgrade(migrateV1toV2);
    // v3 (Stage 4): sync. Existing projects stay on this device until the user uploads them.
    this.version(3)
      .stores({
        projects: 'id, updatedAt, dirty, ownerId',
        conflicts: 'fileId, projectId',
      })
      .upgrade(async (tx) => {
        await tx
          .table('projects')
          .toCollection()
          .modify((p: Record<string, unknown>) => {
            p.dirty = 1;
            p.ownerId = null;
          });
      });
  }
}

const encoder = new TextEncoder();

/** Moves Stage 1 scratch files into a "Scratch" project, keeping their ids (journal keys use them). */
export async function migrateV1toV2(tx: Transaction): Promise<void> {
  const meta = tx.table<MetaRecord, string>('meta');
  const files = tx.table('files');
  const lastLanguage = (await meta.get('lastLanguage'))?.value;
  const wordWrap = (await meta.get('wordWrap'))?.value;
  const old = (await files.toArray()) as {
    id: string;
    languageId: LanguageId;
    content: string;
    createdAt: number;
    updatedAt: number;
  }[];

  if (old.length > 0) {
    const projectId = uuidv7();
    const defaultLanguage = isLanguageId(lastLanguage) ? lastLanguage : old[0]!.languageId;
    await tx.table('projects').add({
      id: projectId,
      name: SCRATCH_PROJECT_NAME,
      description: '',
      defaultLanguage,
      createdAt: Math.min(...old.map((f) => f.createdAt)),
      updatedAt: Math.max(...old.map((f) => f.updatedAt)),
      deletedAt: null,
      localVersion: 1,
      serverVersion: null,
      dirty: 1,
      ownerId: null,
    } satisfies ProjectRecord);
    await files.toCollection().modify((f: Record<string, unknown>) => {
      Object.assign(f, {
        projectId,
        parentId: null,
        kind: 'file',
        contentSize: encoder.encode(String(f.content ?? '')).length,
        scrollTop: 0,
        localVersion: 1,
        serverVersion: null,
        dirty: 1,
        deletedAt: null,
      });
    });

    const sorted = [...old].sort((a, b) => b.updatedAt - a.updatedAt);
    const active = old.find((f) => f.languageId === lastLanguage) ?? sorted[0]!;
    await tx.table('tabs').bulkAdd(
      sorted.map((f, i) => ({
        fileId: f.id,
        projectId,
        order: i,
        lastActiveAt: f.id === active.id ? Date.now() : f.updatedAt,
      })),
    );
    await meta.put({ key: 'lastOpened', value: { projectId, fileId: active.id } });
  }

  if (typeof wordWrap === 'boolean') {
    await tx
      .table('prefs')
      .put({ id: 'local', value: { editor: { wordWrap } }, updatedAt: Date.now() });
  }
  await meta.bulkDelete(['lastLanguage', 'wordWrap']);
}

export const db = new PocketDB();
