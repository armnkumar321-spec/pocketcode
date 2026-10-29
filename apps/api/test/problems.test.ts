import { describe, expect, it } from 'vitest';
import type { SubmitJob } from '@pocketcode/shared';
import { applyRunResult } from '../src/modules/execution/resultsWorker';
import {
  importPackage,
  splitStatement,
  type ProblemPackage,
} from '../src/modules/problems/importer';
import { Client, setupApp, signedInClient } from './helpers';

const { app, deps } = await setupApp();

/** Hidden test data carries this marker; no response may ever contain it. */
const SECRET = 'HIDDEN-SECRET-7f3a';

function pkg(slug: string, overrides: Partial<ProblemPackage['meta']> = {}): ProblemPackage {
  return {
    slug,
    meta: {
      title: `Problem ${slug}`,
      difficulty: 'easy',
      tags: ['math', 'basics'],
      timeLimitMs: 1000,
      memoryLimitKb: 262144,
      checker: 'exact',
      status: 'published',
      ...overrides,
    },
    statementMd: `Add numbers for ${slug}.`,
    inputFormat: 'Two integers.',
    outputFormat: 'Their sum.',
    constraintsMd: 'Small.',
    tests: [
      { ordinal: 1, isSample: true, input: '1 2\n', expectedOutput: '3\n' },
      { ordinal: 2, isSample: false, input: `${SECRET} 5\n`, expectedOutput: `${SECRET}-out\n` },
      { ordinal: 3, isSample: false, input: '10 20\n', expectedOutput: '30\n' },
    ],
    contentHash: `${slug}-v1`,
  };
}

const slugA = `adder-${Date.now()}`;
const slugB = `graph-${Date.now()}`;
await importPackage(deps.db, pkg(slugA));
await importPackage(deps.db, {
  ...pkg(slugB, { difficulty: 'hard', tags: ['graphs'], title: 'Shortest Graph Walk' }),
  contentHash: 'b',
});
await importPackage(deps.db, {
  ...pkg(`draft-${Date.now()}`, { status: 'draft' }),
  contentHash: 'd',
});

const noSecret = (body: string) => expect(body).not.toContain(SECRET);

const complete = (
  submissionId: string,
  outcome: Parameters<typeof applyRunResult>[2] & { type: 'submission-completed' } extends {
    outcome: infer O;
  }
    ? O
    : never,
) =>
  applyRunResult(deps.db, deps.redis, {
    type: 'submission-completed',
    submissionId,
    provider: 'test',
    at: new Date().toISOString(),
    outcome,
  });

describe('importer', () => {
  it('splits statement sections and skips unchanged packages', async () => {
    expect(
      splitStatement(
        '# T\n\nIntro text.\n\n## Input\n\nA\n\n## Output\n\nB\n\n## Constraints\n\nC\n',
      ),
    ).toEqual({
      statementMd: 'Intro text.',
      inputFormat: 'A',
      outputFormat: 'B',
      constraintsMd: 'C',
    });
    expect(await importPackage(deps.db, pkg(slugA))).toBe('unchanged');
    expect(await importPackage(deps.db, { ...pkg(slugA), contentHash: 'v2' })).toBe('updated');
  });
});

describe('problem catalogue', () => {
  it('lists published problems with tags and filters; drafts never appear', async () => {
    const anon = new Client(app);
    const all = (await anon.get('/problems')).json().problems.map((p: { slug: string }) => p.slug);
    expect(all).toEqual(expect.arrayContaining([slugA, slugB]));
    expect(all.some((s: string) => s.startsWith('draft-'))).toBe(false);

    const hard = (await anon.get('/problems?difficulty=hard')).json().problems;
    expect(hard.map((p: { slug: string }) => p.slug)).toContain(slugB);
    expect(hard.map((p: { slug: string }) => p.slug)).not.toContain(slugA);

    const tagged = (await anon.get('/problems?tags=graphs')).json().problems;
    expect(tagged.every((p: { tags: string[] }) => p.tags.includes('graphs'))).toBe(true);

    const found = (await anon.get('/problems?q=shortest%20gra')).json().problems;
    expect(found.map((p: { slug: string }) => p.slug)).toContain(slugB);
    expect((await anon.get('/problems?q=%25%25')).json().problems).toEqual([]);

    const tagList = (await anon.get('/tags')).json().tags;
    expect(
      tagList.find((t: { slug: string }) => t.slug === 'graphs')?.count,
    ).toBeGreaterThanOrEqual(1);
  });

  it('shows the statement and samples only: hidden tests never leave the server', async () => {
    const res = await new Client(app).get(`/problems/${slugA}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      slug: slugA,
      statementMd: `Add numbers for ${slugA}.`,
      inputFormat: 'Two integers.',
      samples: [{ ordinal: 1, input: '1 2\n', output: '3\n' }],
      status: null,
    });
    noSecret(res.body);
    expect((await new Client(app).get('/problems/no-such-problem')).statusCode).toBe(404);
  });
});

describe('submissions', () => {
  it('requires an account', async () => {
    const res = await new Client(app).post(`/problems/${slugA}/submissions`, {
      languageId: 'python3',
      source: 'print(3)',
    });
    expect(res.statusCode).toBe(401);
  });

  it('queues every test for the judge, one submission at a time', async () => {
    const c = await signedInClient(app);
    const res = await c.post(`/problems/${slugA}/submissions`, {
      languageId: 'python3',
      source: 'print(3)',
    });
    expect(res.statusCode).toBe(202);
    const { id } = res.json();
    const job = (await deps.submitQueue.getJob(id))?.data as SubmitJob;
    expect(job.tests).toHaveLength(3);
    expect(job).toMatchObject({ checker: 'exact', languageId: 'python3', fileName: 'main.py' });
    expect(job.limits.cpuMs).toBe(2000); // 1000 ms × Python multiplier 2
    expect(job.limits.wallMs).toBe(4000);

    const second = await c.post(`/problems/${slugA}/submissions`, {
      languageId: 'python3',
      source: 'print(3)',
    });
    expect(second.statusCode).toBe(429);
    await complete(id, { verdict: 'AC', compileOutput: '', results: [] });
    expect(
      (await c.post(`/problems/${slugA}/submissions`, { languageId: 'python3', source: 'x' }))
        .statusCode,
    ).toBe(202);
  });

  it('a hidden-test failure reveals nothing about that test', async () => {
    const c = await signedInClient(app);
    const { id } = (
      await c.post(`/problems/${slugA}/submissions`, {
        languageId: 'cpp17',
        source: 'int main(){}',
      })
    ).json();
    expect((await c.get(`/submissions/${id}`)).json()).toMatchObject({
      verdict: 'queued',
      pollAfterMs: 500,
    });
    await complete(id, {
      verdict: 'WA',
      compileOutput: '',
      results: [
        { ordinal: 1, verdict: 'AC', timeMs: 3, memoryKb: 900, stdoutExcerpt: '3\n' },
        // A buggy worker sending hidden output must still not leak it.
        {
          ordinal: 2,
          verdict: 'WA',
          timeMs: 4,
          memoryKb: 950,
          stdoutExcerpt: `${SECRET}-leak`,
          message: SECRET,
        },
      ],
    });
    const res = await c.get(`/submissions/${id}`);
    expect(res.json()).toMatchObject({
      verdict: 'WA',
      passed: 1,
      total: 3,
      maxTimeMs: 4,
      maxMemoryKb: 950,
      firstFailed: {
        ordinal: 2,
        isSample: false,
        verdict: 'WA',
        message: null,
        input: null,
        expectedOutput: null,
        actualOutput: null,
      },
    });
    noSecret(res.body);
    noSecret((await c.get('/submissions')).body);
  });

  it('a sample failure explains itself with input, expected and actual output', async () => {
    const c = await signedInClient(app);
    const { id } = (
      await c.post(`/problems/${slugA}/submissions`, { languageId: 'python3', source: 'print(4)' })
    ).json();
    await complete(id, {
      verdict: 'WA',
      compileOutput: '',
      results: [
        {
          ordinal: 1,
          verdict: 'WA',
          timeMs: 3,
          memoryKb: 900,
          stdoutExcerpt: '4\n',
          message: 'Line 1: expected "3", got "4"',
        },
      ],
    });
    expect((await c.get(`/submissions/${id}`)).json().firstFailed).toEqual({
      ordinal: 1,
      isSample: true,
      verdict: 'WA',
      message: 'Line 1: expected "3", got "4"',
      input: '1 2\n',
      expectedOutput: '3\n',
      actualOutput: '4\n',
    });
  });

  it('IDOR: submissions are visible to their owner only', async () => {
    const alice = await signedInClient(app);
    const bob = await signedInClient(app);
    const { id } = (
      await alice.post(`/problems/${slugA}/submissions`, {
        languageId: 'python3',
        source: 'print(3)',
      })
    ).json();
    expect((await bob.get(`/submissions/${id}`)).statusCode).toBe(404);
    expect((await bob.get('/submissions')).json().submissions).toEqual([]);
    expect(
      (await alice.get(`/submissions?problem=${slugA}`))
        .json()
        .submissions.map((s: { id: string }) => s.id),
    ).toEqual([id]);
  });
});

describe('progress', () => {
  it('tracks attempted → solved, filters by status, and summarises by difficulty and tag', async () => {
    const c = await signedInClient(app);
    const submit = async (verdict: 'AC' | 'WA') => {
      const { id } = (
        await c.post(`/problems/${slugA}/submissions`, {
          languageId: 'python3',
          source: 'print(3)',
        })
      ).json();
      await complete(id, { verdict, compileOutput: '', results: [] });
    };
    await submit('WA');
    expect((await c.get(`/problems/${slugA}`)).json().status).toBe('attempted');
    await submit('AC');
    await submit('WA'); // a later failure never un-solves
    expect((await c.get(`/problems/${slugA}`)).json().status).toBe('solved');

    const solved = (await c.get('/problems?status=solved'))
      .json()
      .problems.map((p: { slug: string }) => p.slug);
    expect(solved).toEqual([slugA]);
    const unsolved = (await c.get('/problems?status=unsolved'))
      .json()
      .problems.map((p: { slug: string }) => p.slug);
    expect(unsolved).toContain(slugB);
    expect(unsolved).not.toContain(slugA);

    const progress = (await c.get('/me/progress')).json();
    expect(progress.solved).toBe(1);
    expect(progress.attempted).toBe(0);
    expect(
      progress.byDifficulty.find((d: { difficulty: string }) => d.difficulty === 'easy').solved,
    ).toBe(1);
    expect(progress.byTag.find((t: { tag: string }) => t.tag === 'math').solved).toBe(1);
  });
});
