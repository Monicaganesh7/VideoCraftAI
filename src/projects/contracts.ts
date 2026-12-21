import 'server-only';
import { z } from 'zod';
import { commandSchema, int, opaqueId, projectSchema, text, type ProjectRecord } from '../db/records.ts';

const title = z.string().trim().pipe(text(100, 1)).refine(value => value.isWellFormed());
const expectedRevision = int.min(1);
const timestamp = z.string().datetime();
const optionalId = opaqueId.nullable();

export const projectListPath = '/api/projects';
export const projectCreateScope = 'POST ' + projectListPath;
export const projectPath = (id: string) => `${projectListPath}/${id}`;
export const jobPath = (id: string) => `/api/jobs/${id}`;
export const projectFilter = z.enum(['all', 'drafts', 'generating', 'ready', 'scheduled', 'published', 'needs_attention']);
export type ProjectFilter = z.infer<typeof projectFilter>;
export const listProjects = z.object({
  filter: projectFilter.default('all'),
  limit: z.string().regex(/^([1-9]|[1-4][0-9]|50)$/).transform(Number).default('20'),
  cursor: z.string().optional()
}).strict();
export const createProject = z.object({ title: title.default('Untitled video') }).strict();
export const patchProject = z.object({ expectedRevision, title: title.optional(), selectedVideoId: opaqueId.optional() })
  .strict().refine(body => body.title !== undefined || body.selectedVideoId !== undefined);
export const deleteProject = z.object({ expectedRevision, confirm: z.literal(true) }).strict();
export const idempotencyKey = commandSchema.shape.idempotencyKey;

export const projectViewSchema = z.object({
  id: opaqueId, title, revision: expectedRevision, draftRevision: expectedRevision, conversationId: opaqueId,
  currentStoryboardId: optionalId, selectedVideoId: optionalId, latestReadyVideoId: optionalId, activeJobId: optionalId,
  flags: projectSchema.shape.flags, createdAt: timestamp, updatedAt: timestamp
}).strict();

export function projectView(project: ProjectRecord): z.infer<typeof projectViewSchema> {
  return {
    id: project._id, title: project.title, revision: project.revision, draftRevision: project.draftRevision,
    conversationId: project.conversationId, currentStoryboardId: project.currentStoryboardId ?? null,
    selectedVideoId: project.selectedVideoId ?? null, latestReadyVideoId: project.latestReadyVideoId ?? null,
    activeJobId: project.activeJobId ?? null, flags: project.flags,
    createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString()
  };
}

export const deletionAccepted = z.object({
  jobId: opaqueId, resource: z.object({ kind: z.literal('project'), id: opaqueId }).strict(), state: z.literal('queued'),
  statusUrl: z.string()
}).strict();
