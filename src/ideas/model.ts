import { z } from 'zod';
import { projectId } from '../projects/model.ts';
import { timestamp } from '../contracts/common.ts';
import { voicePreset } from '../contracts/input-options.ts';
import { narrationAccent } from '../contracts/narration-voices.ts';

export const plain = (max: number) => z.string().trim().refine(value => value.isWellFormed() && value.length > 0 && [...value].length <= max);
const revision = z.number().int().min(1).max(2147483647);
export const brainstormRequest = z.object({ expectedDraftRevision: revision, prompt: plain(2000) }).strict();
export const selectRequest = z.object({ expectedDraftRevision: revision, jobId: projectId, ideaId: projectId }).strict();
export const suggestionContent = z.object({ topic: plain(2000), hook: plain(500), angle: plain(500), takeaway: plain(500) }).strict();
export const suggestionsResponse = z.object({ suggestions: z.array(suggestionContent).min(3).max(5) }).strict();
export const suggestion = suggestionContent.extend({ id: projectId });
export type Suggestion = z.infer<typeof suggestion>;
export const ideasResult = z.object({ kind: z.literal('ideas'), suggestions: z.array(suggestion).min(3).max(5) }).strict();
export const operationError = z.object({ code: z.string(), message: z.string(), retryable: z.boolean(), correlationId: projectId }).strict();
export const brainstormJobView = z.object({ id: projectId, projectId, type: z.literal('brainstorm'),
  state: z.enum(['queued', 'running', 'succeeded', 'needs_input', 'failed', 'cancelled']),
  result: ideasResult.nullable(), error: operationError.nullable(), createdAt: timestamp, updatedAt: timestamp,
  sourceDraftRevision: revision, mode: z.enum(['live', 'fixture']) });
export type BrainstormJobView = z.infer<typeof brainstormJobView>;
export const messageView = z.object({ id: projectId, conversationId: projectId, sequence: z.number().int().positive().safe(),
  role: z.enum(['user', 'assistant']), text: z.string(), sourceStoryboardId: projectId.nullable(), sourceVideoId: projectId.nullable(),
  jobId: projectId.nullable(), createdAt: timestamp, job: brainstormJobView.nullable() });
export type MessageView = z.infer<typeof messageView>;
export const acceptedIdeas = z.object({ jobId: projectId, resource: z.null(), state: z.literal('queued'), statusUrl: z.string() });
export const voiceCatalogItem = z.object({ preset: voicePreset, label: z.string(), accent: z.literal(narrationAccent),
  available: z.boolean(), sampleAssetId: projectId.nullable(), unavailableReason: z.string().nullable() });
export type VoiceCatalogItem = z.infer<typeof voiceCatalogItem>;
export const voiceGrant = z.object({ url: z.string(), expiresAt: timestamp, contentType: z.literal('audio/mpeg'), bytes: z.number().int().positive() });
