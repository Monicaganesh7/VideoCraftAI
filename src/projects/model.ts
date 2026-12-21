import { z } from 'zod';
import { timestamp } from '../contracts/common.ts';

export const projectId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const projectTitle = z.string().trim().refine(title =>
  title.isWellFormed() && title.length > 0 && [...title].length <= 100);
export const projectQuery = z.string().trim().refine(query =>
  query.isWellFormed() && !query.includes('\0') && [...query].length <= 100);
export const projectFilter = z.enum(['all', 'drafts', 'generating', 'ready', 'scheduled', 'published', 'needs_attention']);
export type ProjectFilter = z.infer<typeof projectFilter>;
export const projectFlags = z.object({
  drafts: z.boolean(), generating: z.boolean(), ready: z.boolean(),
  scheduled: z.boolean(), published: z.boolean(), needsAttention: z.boolean()
}).strict();

const revision = z.number().int().min(1).max(2147483647);
const optionalId = projectId.nullable();
export const projectViewSchema = z.object({
  id: projectId, title: projectTitle, revision, draftRevision: revision, conversationId: projectId,
  currentStoryboardId: optionalId, selectedVideoId: optionalId, latestReadyVideoId: optionalId, activeJobId: optionalId,
  flags: projectFlags, createdAt: timestamp, updatedAt: timestamp
}).strict();
export type ProjectView = z.infer<typeof projectViewSchema>;
