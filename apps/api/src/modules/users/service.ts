import { and, asc, eq, isNull } from 'drizzle-orm';
import { parsePrefs, type Prefs } from '@pocketcode/shared';
import type { AccountExport, Me, PatchPreferencesBody } from '@pocketcode/shared/api';
import type { Db } from '../../db/client';
import { files, problems, projects, submissions, userPreferences, users } from '../../db/schema';
import { AppError, errors } from '../../platform/errors';
import { verifyPassword } from '../auth/passwords';

export async function loadMe(db: Db, userId: string): Promise<Me> {
  const [u] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  if (!u) throw errors.unauthenticated();
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    emailVerified: !!u.emailVerifiedAt,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
  };
}

export async function updateMe(
  db: Db,
  userId: string,
  patch: { displayName: string | null },
): Promise<Me> {
  await db.update(users).set({ displayName: patch.displayName }).where(eq(users.id, userId));
  return loadMe(db, userId);
}

export async function loadPreferences(db: Db, userId: string): Promise<Prefs> {
  const [row] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return parsePrefs({ editor: row?.editor ?? {}, locale: row?.locale ?? 'en' });
}

/** Merges a validated patch into the stored prefs (Zod-validated before write, Blueprint §8). */
export async function updatePreferences(
  db: Db,
  userId: string,
  patch: PatchPreferencesBody,
): Promise<Prefs> {
  const current = await loadPreferences(db, userId);
  const next = parsePrefs({
    editor: { ...current.editor, ...patch.editor },
    locale: patch.locale ?? current.locale,
  });
  await db
    .insert(userPreferences)
    .values({ userId, editor: next.editor, locale: next.locale })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { editor: next.editor, locale: next.locale },
    });
  return next;
}

/** Live projects with their live files, submissions with their source (Blueprint §16, DPDP). */
export async function exportAccount(db: Db, userId: string): Promise<AccountExport> {
  const me = await loadMe(db, userId);
  const [preferences, projectRows, fileRows, submissionRows] = await Promise.all([
    loadPreferences(db, userId),
    db
      .select()
      .from(projects)
      .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)))
      .orderBy(asc(projects.createdAt)),
    db
      .select()
      .from(files)
      .where(and(eq(files.userId, userId), isNull(files.deletedAt)))
      .orderBy(asc(files.createdAt)),
    db
      .select({
        id: submissions.id,
        problem: problems.slug,
        languageId: submissions.languageId,
        verdict: submissions.verdict,
        passedCount: submissions.passedCount,
        totalCount: submissions.totalCount,
        source: submissions.source,
        createdAt: submissions.createdAt,
      })
      .from(submissions)
      .innerJoin(problems, eq(problems.id, submissions.problemId))
      .where(eq(submissions.userId, userId))
      .orderBy(asc(submissions.createdAt)),
  ]);
  const iso = (d: Date) => d.toISOString();
  return {
    format: 'pocketcode-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: {
      email: me.email,
      displayName: me.displayName,
      emailVerified: me.emailVerified,
      createdAt: me.createdAt,
    },
    preferences,
    projects: projectRows.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      defaultLanguage: p.defaultLanguage,
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
      files: fileRows
        .filter((f) => f.projectId === p.id)
        .map((f) => ({
          id: f.id,
          parentId: f.parentId,
          name: f.name,
          kind: f.kind,
          content: f.content,
          createdAt: iso(f.createdAt),
          updatedAt: iso(f.updatedAt),
        })),
    })),
    submissions: submissionRows.map((s) => ({ ...s, createdAt: iso(s.createdAt) })),
  };
}

/**
 * Erases the account for good: every owned row goes with it (ON DELETE CASCADE); audit rows keep
 * only the id. Wrong password → the same generic 401 as login.
 */
export async function deleteAccount(db: Db, userId: string, password: string): Promise<void> {
  const [u] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!(await verifyPassword(u?.passwordHash ?? null, password)))
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Password is incorrect');
  await db.delete(users).where(eq(users.id, userId));
}
