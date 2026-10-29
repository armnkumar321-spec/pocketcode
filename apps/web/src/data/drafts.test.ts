import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_EDITABLE_FILE_BYTES } from '@pocketcode/shared';
import { createDraftsRepo, draftDocId, parseDraftDocId } from './draftsRepo';
import { createFilesRepo } from './filesRepo';
import { createJournal } from './journal';
import { freshDb } from './testDb';

beforeEach(() => localStorage.clear());

describe('draft doc ids', () => {
  it('round-trip and reject anything else', () => {
    const id = draftDocId('two-sum', 'cpp17');
    expect(id).toBe('draft:two-sum:cpp17');
    expect(parseDraftDocId(id)).toEqual({ problemSlug: 'two-sum', languageId: 'cpp17' });
    expect(parseDraftDocId('draft:two-sum:cobol')).toBeNull();
    expect(parseDraftDocId('0190c7e2-0000-7000-8000-000000000001')).toBeNull();
  });
});

describe('drafts as editor documents', () => {
  it('start from the language template, save content and view state', async () => {
    const repo = createDraftsRepo(freshDb());
    const id = draftDocId('two-sum', 'java');
    const doc = await repo.docs.get(id);
    expect(doc).toMatchObject({ id, name: 'Main.java', languageId: 'java', cursor: 0 });
    expect(doc!.content).toContain('public class Main');

    expect(await repo.docs.saveContent(id, 'class X {}', 4)).toEqual({
      ok: true,
      value: undefined,
    });
    await repo.docs.saveViewState(id, 2, 120);
    expect(await repo.docs.get(id)).toMatchObject({
      content: 'class X {}',
      cursor: 2,
      scrollTop: 120,
    });
    expect((await repo.get('two-sum', 'java'))?.content).toBe('class X {}');

    expect(await repo.docs.saveContent(id, 'x'.repeat(MAX_EDITABLE_FILE_BYTES + 1), 0)).toEqual({
      ok: false,
      error: 'too_large',
    });
  });

  it('keeps one draft per problem and language', async () => {
    const repo = createDraftsRepo(freshDb());
    await repo.docs.saveContent(draftDocId('a', 'python3'), 'x', 0); // missing: no implicit create on save
    await repo.docs.get(draftDocId('a', 'python3'));
    await repo.docs.saveContent(draftDocId('a', 'python3'), 'py', 0);
    await repo.docs.get(draftDocId('a', 'cpp17'));
    expect((await repo.get('a', 'python3'))?.content).toBe('py');
    expect((await repo.get('a', 'cpp17'))?.content).toContain('#include');
  });

  it('recovers journalled draft text; the files journal recovery leaves it alone', async () => {
    const db = freshDb();
    const drafts = createDraftsRepo(db);
    const files = createFilesRepo(db);
    const journal = createJournal(localStorage);
    const id = draftDocId('two-sum', 'python3');
    await drafts.docs.get(id);
    journal.write({ fileId: id, content: 'print(42)', cursor: 9, at: Date.now() + 1000 });

    await files.recoverFromJournal(journal);
    expect(journal.entries()).toHaveLength(1);
    expect(await drafts.recoverFromJournal(journal)).toBe(1);
    expect(await drafts.docs.get(id)).toMatchObject({ content: 'print(42)', cursor: 9 });
    expect(journal.entries()).toEqual([]);
  });
});
