import { z } from 'zod';
import { MAX_SOURCE_BYTES } from '../limits';
import { idSchema, languageIdSchema, timestampSchema } from './common';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export const VERDICTS = ['queued', 'running', 'AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'IE'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type SubmissionVerdict = (typeof VERDICTS)[number];

const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(80);
export const slugParams = z.object({ slug: slugSchema });

export const listProblemsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  /** Comma-separated tag slugs; a problem must have all of them. */
  tags: z.string().max(300).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  /** Needs a session; ignored otherwise. */
  status: z.enum(['solved', 'attempted', 'unsolved']).optional(),
  cursor: z.string().max(20).optional(),
});

export const problemSummarySchema = z
  .object({
    slug: z.string(),
    title: z.string(),
    difficulty: z.enum(DIFFICULTIES),
    tags: z.array(z.string()),
    /** The signed-in user's progress; null when not attempted or signed out. */
    status: z.enum(['solved', 'attempted']).nullable(),
  })
  .meta({ id: 'ProblemSummary' });

export const problemListSchema = z.object({
  problems: z.array(problemSummarySchema),
  nextCursor: z.string().nullable(),
});

/** Statement and *sample* tests only. Hidden tests never leave the server (Blueprint §5, §16). */
export const problemDetailSchema = problemSummarySchema
  .extend({
    statementMd: z.string(),
    inputFormat: z.string(),
    outputFormat: z.string(),
    constraintsMd: z.string(),
    timeLimitMs: z.int(),
    memoryLimitKb: z.int(),
    checker: z.enum(['exact', 'token', 'float']),
    samples: z.array(z.object({ ordinal: z.int(), input: z.string(), output: z.string() })),
  })
  .meta({ id: 'ProblemDetail' });

export const tagListSchema = z.object({
  tags: z.array(z.object({ slug: z.string(), name: z.string(), count: z.int() })),
});

export const submitBody = z.object({
  languageId: languageIdSchema,
  source: z.string().min(1).max(MAX_SOURCE_BYTES),
});

export const submitResponse = z.object({
  id: idSchema,
  verdict: z.literal('queued'),
  pollAfterMs: z.int(),
});

export const submissionSummarySchema = z
  .object({
    id: idSchema,
    problem: z.string(),
    languageId: languageIdSchema,
    verdict: z.enum(VERDICTS),
    passed: z.int(),
    total: z.int(),
    maxTimeMs: z.int().nullable(),
    maxMemoryKb: z.int().nullable(),
    createdAt: timestampSchema,
  })
  .meta({ id: 'SubmissionSummary' });

export const submissionSchema = submissionSummarySchema
  .extend({
    source: z.string(),
    compileOutput: z.string(),
    /** The first failing test. Input/output details are present only for sample tests. */
    firstFailed: z
      .object({
        ordinal: z.int(),
        isSample: z.boolean(),
        verdict: z.enum(VERDICTS),
        message: z.string().nullable(),
        input: z.string().nullable(),
        expectedOutput: z.string().nullable(),
        actualOutput: z.string().nullable(),
      })
      .nullable(),
    pollAfterMs: z.int().nullable(),
  })
  .meta({ id: 'Submission' });

export const submissionListQuery = z.object({ problem: slugSchema.optional() });
export const submissionListSchema = z.object({ submissions: z.array(submissionSummarySchema) });

export const progressSchema = z
  .object({
    solved: z.int(),
    attempted: z.int(),
    byDifficulty: z.array(
      z.object({ difficulty: z.enum(DIFFICULTIES), solved: z.int(), total: z.int() }),
    ),
    byTag: z.array(z.object({ tag: z.string(), solved: z.int(), total: z.int() })),
  })
  .meta({ id: 'Progress' });

export type ProblemSummary = z.infer<typeof problemSummarySchema>;
export type ProblemDetail = z.infer<typeof problemDetailSchema>;
export type ProblemList = z.infer<typeof problemListSchema>;
export type TagList = z.infer<typeof tagListSchema>;
export type SubmissionSummary = z.infer<typeof submissionSummarySchema>;
export type Submission = z.infer<typeof submissionSchema>;
export type Progress = z.infer<typeof progressSchema>;
