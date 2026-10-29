import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { CHECKER_KINDS } from '@pocketcode/shared';
import type { Db } from '../../db/client';
import { problemTags, problems, tags, testCases } from '../../db/schema';
import { newId } from '../../platform/crypto';

/** meta.yaml of a problem package (content/problems/<slug>/). */
const metaSchema = z.object({
  title: z.string().min(1).max(120),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  tags: z.array(z.string().regex(/^[a-z0-9-]+$/)).max(10),
  timeLimitMs: z.int().min(100).max(20_000),
  memoryLimitKb: z
    .int()
    .min(16 * 1024)
    .max(1024 * 1024),
  checker: z.enum(CHECKER_KINDS as unknown as ['exact', 'token', 'float']),
  floatEpsilon: z.number().positive().max(1).optional(),
  status: z.enum(['draft', 'published']).default('draft'),
});

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface ProblemPackage {
  slug: string;
  meta: z.infer<typeof metaSchema>;
  statementMd: string;
  inputFormat: string;
  outputFormat: string;
  constraintsMd: string;
  tests: { ordinal: number; isSample: boolean; input: string; expectedOutput: string }[];
  contentHash: string;
}

/** Splits statement.md into the statement and its "## Input/Output/Constraints" sections. */
export function splitStatement(md: string) {
  const body = md.replace(/^# .*\n+/, '');
  const sections: Record<string, string> = {};
  const parts = body.split(/^## +(Input|Output|Constraints)\s*$/m);
  const statementMd = parts[0]!.trim();
  for (let i = 1; i < parts.length; i += 2)
    sections[parts[i]!.toLowerCase()] = parts[i + 1]!.trim();
  return {
    statementMd,
    inputFormat: sections.input ?? '',
    outputFormat: sections.output ?? '',
    constraintsMd: sections.constraints ?? '',
  };
}

export async function readPackage(dir: string, slug: string): Promise<ProblemPackage> {
  if (!SLUG.test(slug)) throw new Error(`${slug}: invalid slug`);
  const root = join(dir, slug);
  const meta = metaSchema.parse(parseYaml(await readFile(join(root, 'meta.yaml'), 'utf8')));
  const statement = await readFile(join(root, 'statement.md'), 'utf8');
  const names = (await readdir(join(root, 'tests'))).filter((n) => n.endsWith('.in')).sort();
  // Samples first, in file order; then hidden tests.
  const ordered = [
    ...names.filter((n) => n.startsWith('sample-')),
    ...names.filter((n) => !n.startsWith('sample-')),
  ];
  if (ordered.length === 0) throw new Error(`${slug}: no tests`);
  const tests = await Promise.all(
    ordered.map(async (name, i) => ({
      ordinal: i + 1,
      isSample: name.startsWith('sample-'),
      input: await readFile(join(root, 'tests', name), 'utf8'),
      expectedOutput: await readFile(join(root, 'tests', name.replace(/\.in$/, '.out')), 'utf8'),
    })),
  );
  if (!tests.some((t) => t.isSample)) throw new Error(`${slug}: needs at least one sample`);
  const hash = createHash('sha256');
  hash.update(JSON.stringify(meta)).update(statement);
  for (const t of tests) hash.update(`\0${t.isSample}\0${t.input}\0${t.expectedOutput}`);
  return { slug, meta, ...splitStatement(statement), tests, contentHash: hash.digest('hex') };
}

const tagName = (slug: string) => slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/**
 * Upserts one package. Unchanged packages (same content hash) are skipped; a changed package
 * replaces its tags and tests in one transaction, keeping the problem id stable.
 */
export async function importPackage(
  db: Db,
  pkg: ProblemPackage,
): Promise<'created' | 'updated' | 'unchanged'> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(problems).where(eq(problems.slug, pkg.slug)).limit(1);
    if (existing?.contentHash === pkg.contentHash) return 'unchanged';
    const id = existing?.id ?? newId();
    const values = {
      title: pkg.meta.title,
      statementMd: pkg.statementMd,
      inputFormat: pkg.inputFormat,
      outputFormat: pkg.outputFormat,
      constraintsMd: pkg.constraintsMd,
      difficulty: pkg.meta.difficulty,
      timeLimitMs: pkg.meta.timeLimitMs,
      memoryLimitKb: pkg.meta.memoryLimitKb,
      checker: pkg.meta.checker,
      floatEpsilon: pkg.meta.floatEpsilon ?? 1e-6,
      status: pkg.meta.status,
      contentHash: pkg.contentHash,
    };
    if (existing) await tx.update(problems).set(values).where(eq(problems.id, id));
    else await tx.insert(problems).values({ id, slug: pkg.slug, ...values });

    for (const slug of pkg.meta.tags) {
      await tx
        .insert(tags)
        .values({ id: newId(), slug, name: tagName(slug) })
        .onConflictDoNothing({ target: tags.slug });
    }
    const tagRows = pkg.meta.tags.length
      ? await tx.select({ id: tags.id }).from(tags).where(inArray(tags.slug, pkg.meta.tags))
      : [];
    await tx.delete(problemTags).where(eq(problemTags.problemId, id));
    if (tagRows.length)
      await tx.insert(problemTags).values(tagRows.map((t) => ({ problemId: id, tagId: t.id })));

    await tx.delete(testCases).where(eq(testCases.problemId, id));
    await tx.insert(testCases).values(pkg.tests.map((t) => ({ id: newId(), problemId: id, ...t })));
    return existing ? 'updated' : 'created';
  });
}

export async function importAll(db: Db, dir: string) {
  const slugs = (await readdir(dir, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();
  const summary = { created: 0, updated: 0, unchanged: 0 };
  for (const slug of slugs) summary[await importPackage(db, await readPackage(dir, slug))]++;
  return { ...summary, total: slugs.length };
}
