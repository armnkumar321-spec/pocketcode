// zod/mini: same Zod schemas, tree-shakable API, ~20 KB gz lighter in the web shell bundle.
import * as z from 'zod/mini';

export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 28;

/**
 * Editor preferences. Shared with the server's `user_preferences.editor` jsonb (Blueprint §8),
 * so every field must stay JSON-serialisable and every change backwards compatible.
 * Each field falls back to its default on its own, so one bad value never resets the rest.
 */
export const editorPrefsSchema = z.object({
  fontSize: z.catch(z.int().check(z.gte(FONT_SIZE_MIN), z.lte(FONT_SIZE_MAX)), 16),
  lineHeight: z.catch(z.number().check(z.gte(1.2), z.lte(2)), 1.55),
  theme: z.catch(z.enum(['system', 'light', 'dark']), 'system'),
  tabSize: z.catch(z.literal([2, 4, 8]), 4),
  /** null = device default (on for phones, off for desktop). */
  wordWrap: z.catch(z.nullable(z.boolean()), null),
  /** Ids of enabled toolbar keys in display order; null = the default set. */
  toolbarKeys: z.catch(
    z.nullable(z.array(z.string().check(z.maxLength(16))).check(z.maxLength(64))),
    null,
  ),
});

/** Every field catches, so an empty object yields the full defaults. */
const editorDefaults = () => editorPrefsSchema.parse({});

/**
 * A non-object (junk, undefined) fails the object check and falls back to the defaults as a whole;
 * a partial object falls back field by field.
 */
export const prefsSchema = z.catch(
  z.object({
    editor: z.catch(editorPrefsSchema, editorDefaults),
    locale: z.catch(z.enum(['en', 'hi']), 'en'),
  }),
  () => ({ editor: editorDefaults(), locale: 'en' as const }),
);

export type EditorPrefs = z.infer<typeof editorPrefsSchema>;
export type Prefs = z.infer<typeof prefsSchema>;
export type Locale = Prefs['locale'];
export type ThemePref = EditorPrefs['theme'];

/** Parses anything (stored JSON, partial patches, junk) into a complete, valid Prefs object. */
export function parsePrefs(input: unknown): Prefs {
  return prefsSchema.parse(input);
}
