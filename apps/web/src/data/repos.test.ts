import { describe, expect, it, vi } from 'vitest';
import { MAX_EDITABLE_FILE_BYTES } from '@pocketcode/shared';
import { createDraftsRepo } from './draftsRepo';
import { createFilesRepo } from './filesRepo';
import { createMetaRepo } from './metaRepo';
import { createPrefsRepo } from './prefsRepo';
import { createProjectsRepo } from './projectsRepo';
import { createTabsRepo } from './tabsRepo';
import { freshDb } from './testDb';

function repos() {
  const db = freshDb();
  return {
    db,
    projects: createProjectsRepo(db),
    files: createFilesRepo(db),
    tabs: createTabsRepo(db),
    prefs: createPrefsRepo(db),
    meta: createMetaRepo(db),
    drafts: createDraftsRepo(db),
  };
}

async function newProject(r: ReturnType<typeof repos>, name = 'DSA') {
  const res = await r.projects.create({ name, languageId: 'cpp17' });
  if (!res.ok) throw new Error(res.error);
  return res.value;
}

describe('projectsRepo', () => {
  it('creates a project with a starter file opened as a tab', async () => {
    const r = repos();
    const { project, file } = await newProject(r, '  Arrays ');
    expect(project.name).toBe('Arrays');
    expect(file.name).toBe('main.cpp');
    expect(file.content).toContain('#include');
    expect(await r.tabs.openFiles(project.id)).toEqual([file]);
    expect(await r.tabs.activeFileId(project.id)).toBe(file.id);
  });

  it('validates names, lists newest first, renames, soft-deletes and restores', async () => {
    const r = repos();
    expect(await r.projects.create({ name: ' ', languageId: 'c' })).toEqual({
      ok: false,
      error: 'empty',
    });
    const a = await newProject(r, 'A');
    await new Promise((res) => setTimeout(res, 2));
    const b = await newProject(r, 'B');
    expect((await r.projects.list()).map((p) => p.name)).toEqual(['B', 'A']);

    expect((await r.projects.rename(a.project.id, 'A2')).ok).toBe(true);
    await r.projects.remove(b.project.id);
    expect((await r.projects.list()).map((p) => p.name)).toEqual(['A2']);
    expect(await r.projects.get(b.project.id)).toBeUndefined();
    await r.projects.restore(b.project.id);
    expect(await r.projects.get(b.project.id)).toBeDefined();
  });

  it('purges old tombstones with their files and tabs', async () => {
    const r = repos();
    const { project } = await newProject(r);
    await r.projects.remove(project.id);
    expect(await r.projects.purgeDeleted(Date.now() + 1)).toBe(1);
    expect(await r.db.files.count()).toBe(0);
    expect(await r.db.tabs.count()).toBe(0);
  });
});

describe('filesRepo', () => {
  it('creates files and folders, detects language, rejects bad or duplicate names', async () => {
    const r = repos();
    const { project } = await newProject(r);
    const folder = await r.files.createFolder(project.id, null, 'lib');
    expect(folder.ok).toBe(true);
    if (!folder.ok) return;
    const py = await r.files.createFile(project.id, folder.value.id, 'util.py');
    expect(py.ok && py.value.languageId).toBe('python3');
    const txt = await r.files.createFile(project.id, null, 'input.txt');
    expect(txt.ok && txt.value.languageId).toBeNull();

    expect(await r.files.createFile(project.id, null, 'MAIN.CPP')).toEqual({
      ok: false,
      error: 'name_taken',
    });
    expect(await r.files.createFile(project.id, null, 'a/b')).toEqual({
      ok: false,
      error: 'invalid_chars',
    });
    // Same name is fine in another folder.
    expect((await r.files.createFile(project.id, folder.value.id, 'main.cpp')).ok).toBe(true);
    if (py.ok) {
      expect(await r.files.createFile(project.id, py.value.id, 'x.c')).toEqual({
        ok: false,
        error: 'not_a_folder',
      });
    }
  });

  it('rename re-detects the language and keeps names unique', async () => {
    const r = repos();
    const { project, file } = await newProject(r);
    await r.files.createFile(project.id, null, 'b.py');
    expect(await r.files.rename(file.id, 'b.py')).toEqual({ ok: false, error: 'name_taken' });
    const renamed = await r.files.rename(file.id, 'Main.java');
    expect(renamed.ok && renamed.value.languageId).toBe('java');
    expect((await r.files.rename(file.id, 'main.java')).ok).toBe(true);
  });

  it('removes a folder recursively, closes its tabs, and restores with a fresh name on conflict', async () => {
    const r = repos();
    const { project } = await newProject(r);
    const folder = await r.files.createFolder(project.id, null, 'src');
    if (!folder.ok) throw new Error();
    const inner = await r.files.createFile(project.id, folder.value.id, 'a.cpp');
    if (!inner.ok) throw new Error();
    await r.tabs.open(project.id, inner.value.id);

    const removed = await r.files.remove(folder.value.id);
    expect(removed.ok && removed.value.sort()).toEqual([folder.value.id, inner.value.id].sort());
    expect((await r.files.listByProject(project.id)).map((f) => f.name)).toEqual(['main.cpp']);
    expect((await r.tabs.openFiles(project.id)).map((f) => f.name)).toEqual(['main.cpp']);

    await r.files.createFolder(project.id, null, 'src');
    if (removed.ok) await r.files.restore(removed.value);
    const names = (await r.files.listByProject(project.id)).map((f) => f.name).sort();
    expect(names).toEqual(['a.cpp', 'main.cpp', 'src', 'src (1)']);
  });

  it('saveContent enforces the cap, bumps the version and touches the project', async () => {
    const r = repos();
    const { project, file } = await newProject(r);
    expect(await r.files.saveContent(file.id, 'x'.repeat(MAX_EDITABLE_FILE_BYTES + 1), 0)).toEqual({
      ok: false,
      error: 'too_large',
    });
    expect((await r.files.saveContent(file.id, 'int x;', 3, project.updatedAt + 100)).ok).toBe(
      true,
    );
    const saved = await r.files.get(file.id);
    expect(saved).toMatchObject({
      content: 'int x;',
      cursor: 3,
      contentSize: 6,
      localVersion: 2,
      dirty: 1,
    });
    expect((await r.projects.get(project.id))?.updatedAt).toBe(project.updatedAt + 100);

    await r.files.saveViewState(file.id, 1, 240);
    expect(await r.files.get(file.id)).toMatchObject({
      cursor: 1,
      scrollTop: 240,
      localVersion: 2,
    });
  });

  it('lists recent files across live projects only', async () => {
    const r = repos();
    const a = await newProject(r, 'A');
    const b = await newProject(r, 'B');
    await r.files.saveContent(a.file.id, 'newest', 0, Date.now() + 1000);
    await r.projects.remove(b.project.id);
    expect((await r.files.recent()).map((x) => [x.projectName, x.file.content])).toEqual([
      ['A', 'newest'],
    ]);
  });
});

describe('tabsRepo', () => {
  it('opens at the end, re-activates, and closes to the neighbour', async () => {
    const r = repos();
    const { project, file: main } = await newProject(r);
    const a = await r.files.createFile(project.id, null, 'a.py');
    const b = await r.files.createFile(project.id, null, 'b.py');
    if (!a.ok || !b.ok) throw new Error();
    await r.tabs.open(project.id, a.value.id);
    await r.tabs.open(project.id, b.value.id);
    expect((await r.tabs.openFiles(project.id)).map((f) => f.name)).toEqual([
      'main.cpp',
      'a.py',
      'b.py',
    ]);
    expect(await r.tabs.activeFileId(project.id)).toBe(b.value.id);

    await new Promise((res) => setTimeout(res, 2));
    await r.tabs.open(project.id, main.id);
    expect(await r.tabs.activeFileId(project.id)).toBe(main.id);

    expect(await r.tabs.close(a.value.id)).toBe(b.value.id);
    expect(await r.tabs.close(b.value.id)).toBe(main.id);
    expect(await r.tabs.close(main.id)).toBeNull();
  });
});

describe('prefsRepo, metaRepo, draftsRepo', () => {
  it('prefs default, merge patches and validate', async () => {
    const r = repos();
    expect((await r.prefs.get()).editor.fontSize).toBe(16);
    await r.prefs.update({ editor: { fontSize: 20 } });
    const next = await r.prefs.update({ locale: 'hi', editor: { tabSize: 2 } });
    expect(next.editor).toMatchObject({ fontSize: 20, tabSize: 2 });
    expect(next.locale).toBe('hi');
    const bad = await r.prefs.update({ editor: { fontSize: 999 } });
    expect(bad.editor.fontSize).toBe(16);
  });

  it('meta stores last opened; drafts round-trip', async () => {
    const r = repos();
    expect(await r.meta.getLastOpened()).toBeNull();
    await r.meta.setLastOpened({ projectId: 'p', fileId: null });
    expect(await r.meta.getLastOpened()).toEqual({ projectId: 'p', fileId: null });
    await r.drafts.save('two-sum', 'cpp17', 'x');
    expect((await r.drafts.get('two-sum', 'cpp17'))?.content).toBe('x');
  });
});

describe('metaRepo.getDeviceId', () => {
  it('works without crypto.randomUUID (plain-http pages are not secure contexts) and is stable', async () => {
    const r = repos();
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    try {
      const id = await r.meta.getDeviceId();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(await r.meta.getDeviceId()).toBe(id);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
