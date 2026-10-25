import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PocketDB } from './db';
import { createFilesRepo } from './filesRepo';
import { createJournal } from './journal';

let db: PocketDB;
let n = 0;

beforeEach(() => {
  localStorage.clear();
  db = new PocketDB(`journal-test-${n++}`);
});
afterEach(async () => {
  await db.delete();
});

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
    const repo = createFilesRepo(db);
    const journal = createJournal(localStorage);
    const cpp = await repo.openScratch('cpp17');
    const py = await repo.openScratch('python3');

    journal.write({ fileId: cpp.id, content: 'newer', cursor: 3, at: cpp.updatedAt + 10 });
    journal.write({ fileId: py.id, content: 'older', cursor: 0, at: py.updatedAt - 10 });
    journal.write({ fileId: 'deleted-file', content: 'orphan', cursor: 0, at: Date.now() });

    await expect(repo.recoverFromJournal(journal)).resolves.toBe(1);
    expect((await repo.get(cpp.id))?.content).toBe('newer');
    expect((await repo.get(cpp.id))?.cursor).toBe(3);
    expect((await repo.get(py.id))?.content).toBe(py.content);
    expect(journal.entries()).toEqual([]);
  });
});
