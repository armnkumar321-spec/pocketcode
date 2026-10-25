import { z } from 'zod';
import { MAX_SOURCE_BYTES, MAX_STDIN_BYTES } from '../limits';
import { idSchema, languageIdSchema, timestampSchema } from './common';

export const RUN_STATUSES = ['queued', 'running', 'completed'] as const;
export const RUN_OUTCOMES = [
  'ok',
  'compile_error',
  'runtime_error',
  'time_limit',
  'memory_limit',
  'output_limit',
  'internal_error',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export type RunOutcome = (typeof RUN_OUTCOMES)[number];

export const createRunBody = z.object({
  languageId: languageIdSchema,
  /** MVP: a single source file (multi-file builds are Phase 3). */
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        content: z.string().max(MAX_SOURCE_BYTES),
      }),
    )
    .length(1),
  entry: z.string().trim().min(1).max(100),
  stdin: z.string().max(MAX_STDIN_BYTES).default(''),
});

export const createRunResponse = z.object({
  id: idSchema,
  status: z.literal('queued'),
  pollAfterMs: z.int(),
});

export const runSchema = z
  .object({
    id: idSchema,
    languageId: languageIdSchema,
    status: z.enum(RUN_STATUSES),
    outcome: z.enum(RUN_OUTCOMES).nullable(),
    stdout: z.string(),
    stderr: z.string(),
    compileOutput: z.string(),
    exitCode: z.int().nullable(),
    /** As reported by the sandbox; approximate (Blueprint §10). */
    timeMs: z.int().nullable(),
    memoryKb: z.int().nullable(),
    truncated: z.boolean(),
    createdAt: timestampSchema,
    pollAfterMs: z.int().nullable(),
  })
  .meta({ id: 'Run' });

export const languagesResponse = z.object({
  languages: z.array(
    z.object({
      id: languageIdSchema,
      displayName: z.string(),
      fileExt: z.string(),
      limits: z.object({ cpuMs: z.int(), wallMs: z.int(), memoryKb: z.int() }),
    }),
  ),
});

export type CreateRunBody = z.input<typeof createRunBody>;
export type Run = z.infer<typeof runSchema>;
export type LanguagesResponse = z.infer<typeof languagesResponse>;
