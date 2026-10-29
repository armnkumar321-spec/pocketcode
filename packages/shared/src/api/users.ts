import { z } from 'zod';
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../prefs';
import { idSchema, timestampSchema } from './common';

/** PATCH /me/preferences: strict (bad values are rejected, not silently replaced). */
export const patchPreferencesBody = z.object({
  editor: z
    .object({
      fontSize: z.int().min(FONT_SIZE_MIN).max(FONT_SIZE_MAX),
      lineHeight: z.number().min(1.2).max(2),
      theme: z.enum(['system', 'light', 'dark']),
      tabSize: z.union([z.literal(2), z.literal(4), z.literal(8)]),
      wordWrap: z.boolean().nullable(),
      toolbarKeys: z.array(z.string().max(16)).max(64).nullable(),
    })
    .partial()
    .optional(),
  locale: z.enum(['en', 'hi']).optional(),
});

export const preferencesSchema = z
  .object({
    editor: z.object({
      fontSize: z.number(),
      lineHeight: z.number(),
      theme: z.enum(['system', 'light', 'dark']),
      tabSize: z.number(),
      wordWrap: z.boolean().nullable(),
      toolbarKeys: z.array(z.string()).nullable(),
    }),
    locale: z.enum(['en', 'hi']),
  })
  .meta({ id: 'Preferences' });

export const patchMeBody = z.object({ displayName: z.string().trim().min(1).max(60).nullable() });
export type PatchPreferencesBody = z.infer<typeof patchPreferencesBody>;

/** DELETE /me: the password again, so a borrowed unlocked phone can't erase an account. */
export const deleteAccountBody = z.object({ password: z.string().min(1).max(256) });
export type DeleteAccountBody = z.infer<typeof deleteAccountBody>;

const exportFile = z.object({
  id: idSchema,
  parentId: idSchema.nullable(),
  name: z.string(),
  kind: z.enum(['file', 'folder']),
  content: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

/** GET /me/export (Blueprint §16, DPDP): everything the account holds, as one JSON file. */
export const accountExportSchema = z
  .object({
    format: z.literal('pocketcode-export'),
    version: z.literal(1),
    exportedAt: timestampSchema,
    account: z.object({
      email: z.string(),
      displayName: z.string().nullable(),
      emailVerified: z.boolean(),
      createdAt: timestampSchema,
    }),
    preferences: preferencesSchema,
    projects: z.array(
      z.object({
        id: idSchema,
        name: z.string(),
        description: z.string(),
        defaultLanguage: z.string(),
        createdAt: timestampSchema,
        updatedAt: timestampSchema,
        files: z.array(exportFile),
      }),
    ),
    submissions: z.array(
      z.object({
        id: idSchema,
        problem: z.string(),
        languageId: z.string(),
        verdict: z.string(),
        passedCount: z.number(),
        totalCount: z.number(),
        source: z.string(),
        createdAt: timestampSchema,
      }),
    ),
  })
  .meta({ id: 'AccountExport' });
export type AccountExport = z.infer<typeof accountExportSchema>;
