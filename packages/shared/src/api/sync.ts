import { z } from 'zod';
import { MAX_EDITABLE_FILE_BYTES, SYNC } from '../limits';
import { idSchema, languageIdSchema, timestampSchema } from './common';

/**
 * Sync (Blueprint §14): version + hash per row, a server-issued monotonic cursor, tombstones.
 * The server computes content hashes itself, so clients without WebCrypto (plain-http LAN) work.
 */
export const syncProjectSchema = z
  .object({
    id: idSchema,
    name: z.string(),
    description: z.string(),
    defaultLanguage: languageIdSchema,
    version: z.int(),
    deleted: z.boolean(),
    updatedAt: timestampSchema,
  })
  .meta({ id: 'SyncProject' });

export const syncFileSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    parentId: idSchema.nullable(),
    name: z.string(),
    kind: z.enum(['file', 'folder']),
    content: z.string(),
    contentHash: z.string(),
    version: z.int(),
    deleted: z.boolean(),
    updatedAt: timestampSchema,
  })
  .meta({ id: 'SyncFile' });

export const pullQuery = z.object({ since: z.coerce.number().int().min(0).default(0) });
export const pullResponse = z.object({
  projects: z.array(syncProjectSchema),
  files: z.array(syncFileSchema),
  /** Pass back as `since`; covers everything returned. */
  cursor: z.int(),
  hasMore: z.boolean(),
});

/** `baseVersion: null` means "created on this device, never synced". */
export const pushProjectItem = z.object({
  id: idSchema,
  baseVersion: z.int().min(1).nullable(),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(500),
  defaultLanguage: languageIdSchema,
  deleted: z.boolean(),
});
export const pushFileItem = z.object({
  id: idSchema,
  projectId: idSchema,
  parentId: idSchema.nullable(),
  name: z.string().trim().min(1).max(100),
  kind: z.enum(['file', 'folder']),
  baseVersion: z.int().min(1).nullable(),
  content: z.string().max(MAX_EDITABLE_FILE_BYTES),
  deleted: z.boolean(),
});
export const pushBody = z.object({
  projects: z.array(pushProjectItem).max(SYNC.pushMaxItems).default([]),
  files: z.array(pushFileItem).max(SYNC.pushMaxItems).default([]),
});

export const PUSH_REJECT_REASONS = [
  'missing_project',
  'missing_parent',
  'too_large',
  'invalid_name',
  'forbidden',
] as const;

const okResult = z.object({ id: idSchema, status: z.literal('ok'), version: z.int() });
const nameTakenResult = z.object({ id: idSchema, status: z.literal('name_taken') });
const rejectedResult = z.object({
  id: idSchema,
  status: z.literal('rejected'),
  reason: z.enum(PUSH_REJECT_REASONS),
});
export const pushProjectResult = z.discriminatedUnion('status', [
  okResult,
  rejectedResult,
  z.object({ id: idSchema, status: z.literal('conflict'), server: syncProjectSchema }),
]);
export const pushFileResult = z.discriminatedUnion('status', [
  okResult,
  nameTakenResult,
  rejectedResult,
  z.object({ id: idSchema, status: z.literal('conflict'), server: syncFileSchema }),
]);
export const pushResponse = z.object({
  projects: z.array(pushProjectResult),
  files: z.array(pushFileResult),
});

export type SyncProject = z.infer<typeof syncProjectSchema>;
export type SyncFile = z.infer<typeof syncFileSchema>;
export type PullResponse = z.infer<typeof pullResponse>;
export type PushProjectItem = z.infer<typeof pushProjectItem>;
export type PushFileItem = z.infer<typeof pushFileItem>;
export type PushBody = z.input<typeof pushBody>;
export type PushProjectResult = z.infer<typeof pushProjectResult>;
export type PushFileResult = z.infer<typeof pushFileResult>;
export type PushResponse = z.infer<typeof pushResponse>;
