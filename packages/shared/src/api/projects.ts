import { z } from 'zod';
import { MAX_EDITABLE_FILE_BYTES } from '../limits';
import { idSchema, languageIdSchema, timestampSchema } from './common';

const nameSchema = z.string().trim().min(1).max(100);

export const projectSchema = z
  .object({
    id: idSchema,
    name: z.string(),
    description: z.string(),
    defaultLanguage: languageIdSchema,
    version: z.int(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .meta({ id: 'Project' });

export const createProjectBody = z.object({
  /** Clients may create ids offline (UUID v7, Blueprint §8). */
  id: idSchema.optional(),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(500).default(''),
  defaultLanguage: languageIdSchema,
});
export const patchProjectBody = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().max(500).optional(),
  defaultLanguage: languageIdSchema.optional(),
});

export const fileMetaSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    parentId: idSchema.nullable(),
    name: z.string(),
    kind: z.enum(['file', 'folder']),
    languageId: languageIdSchema.nullable(),
    contentSizeBytes: z.int(),
    contentHash: z.string(),
    version: z.int(),
    updatedAt: timestampSchema,
  })
  .meta({ id: 'FileMeta' });
export const fileSchema = fileMetaSchema.extend({ content: z.string() }).meta({ id: 'File' });

/** 256 KB cap in bytes; checked again server-side on the UTF-8 length. */
const contentSchema = z.string().max(MAX_EDITABLE_FILE_BYTES);

export const createFileBody = z.object({
  id: idSchema.optional(),
  parentId: idSchema.nullable().default(null),
  name: nameSchema,
  kind: z.enum(['file', 'folder']).default('file'),
  content: contentSchema.default(''),
});
export const patchFileBody = z
  .object({
    /** Optimistic concurrency (Blueprint §9): the version the client last saw. */
    baseVersion: z.int().min(1),
    content: contentSchema.optional(),
    name: nameSchema.optional(),
  })
  .refine((b) => b.content !== undefined || b.name !== undefined, { message: 'Nothing to update' });

export const versionConflictDetails = z.object({
  serverVersion: z.int(),
  serverContentHash: z.string(),
});

export type Project = z.infer<typeof projectSchema>;
export type FileMeta = z.infer<typeof fileMetaSchema>;
export type ApiFile = z.infer<typeof fileSchema>;
