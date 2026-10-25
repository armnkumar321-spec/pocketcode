import { eq, sql } from 'drizzle-orm';
import { LANGUAGES, RUN_LIMITS, type LanguageId } from '@pocketcode/shared';
import type { Db } from '../../db/client';
import { languages } from '../../db/schema';

/**
 * Upserts the shared registry into `languages` without touching `enabled`, which admins own
 * (Blueprint §8: admin-managed; §23: a new language is a registry row + golden tests).
 */
export async function syncLanguages(db: Db): Promise<void> {
  for (const l of LANGUAGES) {
    await db
      .insert(languages)
      .values({
        id: l.id,
        displayName: l.displayName,
        judge0LanguageId: l.judge0Id,
        fileExt: l.fileExt,
        timeMultiplier: l.timeMultiplier,
      })
      .onConflictDoUpdate({
        target: languages.id,
        set: {
          displayName: sql`excluded.display_name`,
          judge0LanguageId: sql`excluded.judge0_language_id`,
          fileExt: sql`excluded.file_ext`,
          timeMultiplier: sql`excluded.time_multiplier`,
        },
      });
  }
}

export async function enabledLanguages(db: Db) {
  return db.select().from(languages).where(eq(languages.enabled, true)).orderBy(languages.id);
}

/** Per-language limits: CPU (and wall) scale with the language's time multiplier. */
export function limitsFor(timeMultiplier: number) {
  return {
    ...RUN_LIMITS,
    cpuMs: Math.round(RUN_LIMITS.cpuMs * timeMultiplier),
    wallMs: Math.round(RUN_LIMITS.wallMs * timeMultiplier),
  };
}

export type { LanguageId };
