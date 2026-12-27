import { z } from 'zod';
import { digest, timestamp } from '../contracts/common.ts';
import { draftSchema } from '../contracts/plan.ts';
import { operationError } from '../ideas/model.ts';
import { projectId } from '../projects/model.ts';

const revision = z.number().int().min(1).max(2147483647);
const draftRevisionRequest = z.object({ expectedDraftRevision: revision }).strict();
export const generateRequest = draftRevisionRequest.extend({ paidQuoteHash: digest.optional() });
export const revisionRequest = draftRevisionRequest.extend({
  source: z.object({ kind: z.literal('storyboard'), id: projectId, hash: digest }).strict(),
  instruction: z.string().trim().min(1).max(4000),
  sceneId: projectId.optional()
});
export const approvalRequest = draftRevisionRequest.extend({ expectedContentHash: digest, approve: z.literal(true) });
export const approvalView = z.object({
  id: projectId, storyboardId: projectId, reviewedDraftRevision: revision, reviewedDraftHash: digest,
  approvedAt: timestamp, reason: z.enum(['explicit', 'visual_inheritance'])
}).strict();
export const applyRequest = draftRevisionRequest.extend({ storyboardId: projectId, expectedContentHash: digest });
export const storyboardResult = z.object({ kind: z.literal('storyboard'), storyboardId: projectId, requiresApply: z.literal(true) }).strict();
export const acceptedStoryboard = z.object({ jobId: projectId, resource: z.null(), state: z.literal('queued'), statusUrl: z.string() }).strict();
export const storyboardJobView = z.object({
  id: projectId, projectId, type: z.enum(['storyboard', 'revision']), state: z.enum(['queued', 'running', 'succeeded', 'needs_input', 'failed', 'cancelled']),
  result: storyboardResult.nullable(), error: operationError.nullable(), sourceDraftRevision: revision, mode: z.enum(['live', 'fixture'])
});
const fieldIssue = z.object({ path: z.string().max(300), code: z.string().max(80), message: z.string().max(500) }).strict();
export const storyboardSummary = z.object({
  id: projectId, projectId, parentId: projectId.nullable(), sourceDraftRevision: revision, state: z.enum(['review_ready', 'approved']),
  title: z.string(), contentHash: digest, storyHash: digest, estimatedDurationSeconds: z.number().positive().finite(),
  warnings: z.array(fieldIssue).max(30), changedSceneIds: z.array(projectId).max(12), changeSummary: z.string().max(2000).nullable(),
  approvalId: projectId.nullable(), mode: z.enum(['live', 'fixture']), createdAt: timestamp
}).strict();
export const storyboardView = storyboardSummary.extend({ content: draftSchema });
export type StoryboardView = z.infer<typeof storyboardView>;
export type StoryboardJobView = z.infer<typeof storyboardJobView>;

export const storyboardList = z.object({
  data: z.array(storyboardSummary).max(50),
  page: z.object({ hasMore: z.boolean(), nextCursor: z.string().nullable() })
});
export const listStoryboards = z.object({
  limit: z.string().regex(/^([1-9]|[1-4][0-9]|50)$/).transform(Number).default('20'),
  cursor: z.string().max(2048).optional()
}).strict();
export const pilotTopic = 'How water moves through the water cycle';
