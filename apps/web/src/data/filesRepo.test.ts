import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_EDITABLE_FILE_BYTES } from '@pocketcode/shared';
import { PocketDB } from './db';
import { createFilesRepo, scratchFileId } from './filesRepo';
import { createMetaRepo } from './metaRepo';

let n = 0;
const dbs: PocketDB[] = [];
function freshDb() {
  const db = new PocketDB(`test-${n++}`);
  dbs.push(db);
  return db;
}

afterEach(async () => {
  await Promise.all(dbs.splice(0).map((db) => db.delete()));
});

describe('filesRepo', () => {
  it('creates a scratch file from the template once, then returns the saved copy', async () => {
    const repo = createFilesRepo(freshDb());
    const first = await repo.openScratch('cpp17');
    expect(first.id).toBe(scratchFileId('cpp17'));
    expect(first.name).toBe('main.cpp');
    expect(first.content).toContain('#include');

    await expect(repo.saveContent(first.id, 'int main(){}', 5)).resolves.toEqual({ ok: true });
    const again = await repo.openScratch('cpp17');
    expect(again.content).toBe('int main(){}');
    expect(again.cursor).toBe(5);
  });

  it('names the Java scratch file Main.java', async () => {
    const repo = createFilesRepo(freshDb());
    expect((await repo.openScratch('java')).name).toBe('Main.java');
  });

  it('refuses content over the 256 KB cap and leaves the stored copy intact', async () => {
    const repo = createFilesRepo(freshDb());
    const file = await repo.openScratch('python3');
    const big = 'x'.repeat(MAX_EDITABLE_FILE_BYTES + 1);
    await expect(repo.saveContent(file.id, big, 0)).resolves.toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect((await repo.get(file.id))?.content).toBe(file.content);
  });

  it('reports a missing file instead of creating one', async () => {
    const repo = createFilesRepo(freshDb());
    await expect(repo.saveContent('nope', 'x', 0)).resolves.toEqual({
      ok: false,
      reason: 'missing',
    });
  });
});

describe('metaRepo', () => {
  it('round-trips last language and word wrap, ignoring junk', async () => {
    const db = freshDb();
    const meta = createMetaRepo(db);
    expect(await meta.getLastLanguage()).toBeNull();
    await meta.setLastLanguage('java');
    expect(await meta.getLastLanguage()).toBe('java');
    await db.meta.put({ key: 'lastLanguage', value: 'cobol' });
    expect(await meta.getLastLanguage()).toBeNull();

    expect(await meta.getWordWrap()).toBeNull();
    await meta.setWordWrap(false);
    expect(await meta.getWordWrap()).toBe(false);
  });
});
