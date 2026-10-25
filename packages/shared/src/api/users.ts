import { z } from 'zod';
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../prefs';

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
