import 'server-only';
import { z } from 'zod';
import { commandSchema, int, opaqueId, type ProjectRecord } from '../db/records.ts';
import { projectFilter, projectQuery, projectTitle, type ProjectView } from './model.ts';

const expectedRevision = int.min(1);

export const projectListPath = '/api/projects';
export const projectCreateScope = 'POST ' + projectListPath;
export const projectPath = (id: string) => `${projectListPath}/${id}`;
export const jobPath = (id: string) => `/api/jobs/${id}`;
export const listProjects = z.object({
  filter: projectFilter.default('all'),
  limit: z.string().regex(/^([1-9]|[1-4][0-9]|50)$/).transform(Number).default('20'),
  q: projectQuery.default(''),
  cursor: z.string().optional()
}).strict();
export const createProject = z.object({ title: projectTitle.default('Untitled video') }).strict();
export const patchProject = z.object({ expectedRevision, title: projectTitle.optional(), selectedVideoId: opaqueId.optional() })
  .strict().refine(body => body.title !== undefined || body.selectedVideoId !== undefined);
export const deleteProject = z.object({ expectedRevision, confirm: z.literal(true) }).strict();
export const idempotencyKey = commandSchema.shape.idempotencyKey;

export function projectView(project: ProjectRecord): ProjectView {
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
