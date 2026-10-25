import { beforeEach, describe, expect, it } from 'vitest';
import { createFilesRepo } from './filesRepo';
import { createJournal } from './journal';
import { createProjectsRepo } from './projectsRepo';
import { freshDb } from './testDb';

beforeEach(() => localStorage.clear());

describe('journal', () => {
  it('writes, lists and settles entries', () => {
    const journal = createJournal(localStorage);
    expect(journal.write({ fileId: 'a', content: 'x', cursor: 1, at: 100 })).toBe(true);
    expect(journal.entries()).toEqual([{ fileId: 'a', content: 'x', cursor: 1, at: 100 }]);

    // A save that started before the entry was written must not drop it.
    journal.settle('a', 99);
    expect(journal.entries()).toHaveLength(1);
    journal.settle('a', 100);
    expect(journal.entries()).toHaveLength(0);
  });

  it('ignores malformed entries and works without storage', () => {
    localStorage.setItem('pocketcode:journal:bad', '{not json');
    localStorage.setItem('pocketcode:journal:wrong', JSON.stringify({ fileId: 1 }));
    expect(createJournal(localStorage).entries()).toEqual([]);

    const none = createJournal(null);
    expect(none.write({ fileId: 'a', content: '', cursor: 0, at: 1 })).toBe(false);
    expect(none.entries()).toEqual([]);
  });
});

describe('filesRepo.recoverFromJournal', () => {
  it('applies entries newer than the stored file and drops stale ones', async () => {
    const db = freshDb();
    const projects = createProjectsRepo(db);
    const repo = createFilesRepo(db);
    const journal = createJournal(localStorage);
    const created = await projects.create({ name: 'P', languageId: 'cpp17' });
    if (!created.ok) throw new Error(created.error);
    const cpp = created.value.file;
    const py = await repo.createFile(cpp.projectId, null, 'b.py', 'print(1)');
    if (!py.ok) throw new Error(py.error);

    journal.write({ fileId: cpp.id, content: 'newer', cursor: 3, at: cpp.updatedAt + 10 });
    journal.write({
      fileId: py.value.id,
      content: 'older',
      cursor: 0,
      at: py.value.updatedAt - 10,
    });
    journal.write({ fileId: 'deleted-file', content: 'orphan', cursor: 0, at: Date.now() });

    await expect(repo.recoverFromJournal(journal)).resolves.toBe(1);
    expect((await repo.get(cpp.id))?.content).toBe('newer');
    expect((await repo.get(cpp.id))?.cursor).toBe(3);
    expect((await repo.get(py.value.id))?.content).toBe('print(1)');
    expect(journal.entries()).toEqual([]);
  });
});
