import { z } from 'zod';
import { projectViewSchema, type ProjectView } from '../../src/projects/model.ts';
import { signInLocation } from '../../src/auth/navigation.ts';

export class ProjectRequestError extends Error {
  readonly code: string;
  readonly uncertain: boolean;
  readonly retryAfter?: number;

  constructor(code: string, uncertain = false, retryAfter?: number) {
    super(code);
    this.code = code;
    this.uncertain = uncertain;
    this.retryAfter = retryAfter;
  }
}

const responseError = z.object({ error: z.object({ code: z.string().max(80) }) });
export const projectResponse = z.object({ data: projectViewSchema.strip() });
export const listResponse = z.object({
  data: z.array(projectViewSchema.strip()).max(50),
  page: z.object({ nextCursor: z.string().max(2048).nullable(), hasMore: z.boolean() })
});
export const deleteResponse = z.object({
  data: z.object({ resource: z.object({ kind: z.literal('project'), id: projectViewSchema.shape.id }),
    jobId: projectViewSchema.shape.id, state: z.literal('queued') })
});

export async function requestProject<T extends z.ZodTypeAny>(path: string, schema: T, options: RequestInit = {}): Promise<z.output<T>> {
  const timeout = AbortSignal.timeout(15_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options, signal });
  } catch {
    throw new ProjectRequestError('CONNECTION', true);
  }
  if (response.status === 401) throw new ProjectRequestError('SESSION_EXPIRED');
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = responseError.safeParse(body);
    const code = error.success ? error.data.error.code : 'SERVICE_UNAVAILABLE';
    const retryAfter = Number(response.headers.get('Retry-After'));
    throw new ProjectRequestError(code, response.status >= 500 || code === 'COMMAND_IN_PROGRESS', Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new ProjectRequestError('CONNECTION', true);
  return result.data;
}

export function mergeProjects(current: ProjectView[], incoming: ProjectView[]) {
  const projects = new Map(current.map(project => [project.id, project]));
  for (const project of incoming) projects.set(project.id, project);
  return [...projects.values()];
}

export function redirectProjectAccess(error: unknown) {
  if (!(error instanceof ProjectRequestError)) return false;
  if (error.code !== 'SESSION_EXPIRED' && error.code !== 'ACCESS_DISABLED') return false;
  window.location.replace(signInLocation(window.location.pathname, error.code === 'ACCESS_DISABLED' ? 'disabled' : 'expired'));
  return true;
}

export function projectErrorMessage(error: unknown) {
  const code = error instanceof ProjectRequestError ? error.code : '';
  switch (code) {
    case 'REVISION_CONFLICT': return 'This project changed in another tab. Reload its details and review them before trying again.';
    case 'NOT_FOUND': return 'This project is no longer available. Refresh your projects.';
    case 'INVALID_CURSOR': return 'This page expired. Refresh your projects to continue.';
    case 'VALIDATION_FAILED': return 'Enter a project title between 1 and 100 characters.';
    case 'COMMAND_IN_PROGRESS': return 'This request is still being processed. Retry the same request to check its result.';
    default: return 'We couldn’t confirm the request. Check your connection and try again.';
  }
}

export const projectIdeaPath = (id: string) => '/projects/' + encodeURIComponent(id) + '/idea';
