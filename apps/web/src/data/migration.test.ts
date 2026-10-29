import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { PocketDB, SCRATCH_PROJECT_NAME } from './db';
import { createMetaRepo } from './metaRepo';
import { createPrefsRepo } from './prefsRepo';
import { createTabsRepo } from './tabsRepo';

const name = 'migration-test';
afterEach(() => Dexie.delete(name));

describe('Dexie v1 → v2 migration', () => {
  it('moves Stage 1 scratch files into a Scratch project and keeps ids, tabs and prefs', async () => {
    const v1 = new Dexie(name);
    v1.version(1).stores({ files: 'id, updatedAt', meta: 'key' });
    await v1.table('files').bulkAdd([
      {
        id: 'scratch-cpp17',
        name: 'main.cpp',
        languageId: 'cpp17',
        content: 'int a;',
        cursor: 2,
        createdAt: 1,
        updatedAt: 10,
      },
      {
        id: 'scratch-python3',
        name: 'main.py',
        languageId: 'python3',
        content: 'print(1)',
        cursor: 0,
        createdAt: 2,
        updatedAt: 20,
      },
    ]);
    await v1.table('meta').bulkPut([
      { key: 'lastLanguage', value: 'cpp17' },
      { key: 'wordWrap', value: false },
    ]);
    v1.close();

    const db = new PocketDB(name);
    const projects = await db.projects.toArray();
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      name: SCRATCH_PROJECT_NAME,
      defaultLanguage: 'cpp17',
      updatedAt: 20,
    });

    const cpp = await db.files.get('scratch-cpp17');
    expect(cpp).toMatchObject({
      projectId: projects[0]!.id,
      parentId: null,
      kind: 'file',
      content: 'int a;',
      cursor: 2,
      contentSize: 6,
      deletedAt: null,
    });

    const tabs = createTabsRepo(db);
    expect((await tabs.openFiles(projects[0]!.id)).map((f) => f.id)).toEqual([
      'scratch-python3',
      'scratch-cpp17',
    ]);
    expect(await tabs.activeFileId(projects[0]!.id)).toBe('scratch-cpp17');
    expect(await createMetaRepo(db).getLastOpened()).toEqual({
      projectId: projects[0]!.id,
      fileId: 'scratch-cpp17',
    });
    expect((await createPrefsRepo(db).get()).editor.wordWrap).toBe(false);
    expect(await db.meta.get('lastLanguage')).toBeUndefined();
    db.close();
  });

  it('creates nothing for a fresh install', async () => {
    const db = new PocketDB(name);
    expect(await db.projects.count()).toBe(0);
    db.close();
  });
});

describe('Dexie v2 → v3 migration (sync)', () => {
  it('keeps existing projects on this device until the user uploads them', async () => {
    const v2 = new Dexie(name);
    v2.version(2).stores({
      projects: 'id, updatedAt',
      files: 'id, projectId, updatedAt, dirty',
      tabs: 'fileId, projectId',
      drafts: 'key',
      prefs: 'id',
      meta: 'key',
    });
    await v2.table('projects').add({
      id: 'p1',
      name: 'Old',
      description: '',
      defaultLanguage: 'cpp17',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      localVersion: 3,
      serverVersion: null,
    });
    v2.close();

    const db = new PocketDB(name);
    expect(await db.projects.get('p1')).toMatchObject({ name: 'Old', dirty: 1, ownerId: null });
    expect(await db.conflicts.count()).toBe(0);
    db.close();
  });
});
