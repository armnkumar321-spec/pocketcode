import { and, eq, isNull } from 'drizzle-orm';
import { parsePrefs, type Prefs } from '@pocketcode/shared';
import type { Me, PatchPreferencesBody } from '@pocketcode/shared/api';
import type { Db } from '../../db/client';
import { userPreferences, users } from '../../db/schema';
import { errors } from '../../platform/errors';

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
