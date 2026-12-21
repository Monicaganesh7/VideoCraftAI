import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { readSession, type AuthDependencies } from '../auth/http.ts';
import { authDependencies } from '../auth/runtime.ts';
import { opaqueId } from '../db/records.ts';
import { HttpFailure, readJsonBody } from '../http/request.ts';
import { getCleanupJob } from './cleanup.ts';
import { createProject, deleteProject, idempotencyKey, listProjects, patchProject } from './contracts.ts';
import { projectNotFound, projectService } from './service.ts';
import { draftPatch } from './draft-model.ts';
import { getIdeaDraft, saveIdeaDraft } from './drafts.ts';

type ProjectAction = 'list' | 'create' | 'read' | 'patch' | 'delete' | 'cleanup-status' | 'draft-read' | 'draft-patch';
const methods = {
  list: 'GET', create: 'POST', read: 'GET', patch: 'PATCH', delete: 'DELETE', 'cleanup-status': 'GET',
  'draft-read': 'GET', 'draft-patch': 'PATCH'
};
const invalidQuery = () => new HttpFailure(400, 'INVALID_QUERY', 'Check the request query.');
const invalidBody = () => new HttpFailure(422, 'VALIDATION_FAILED', 'Review the request fields and required preconditions.');

function validate<T extends z.ZodTypeAny>(schema: T, value: unknown, failure: () => HttpFailure): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw failure();
  return result.data;
}

export async function handleProject(request: Request, action: ProjectAction, id?: string,
  load: () => Promise<AuthDependencies> = authDependencies) {
  const requestId = 'req_' + randomUUID();
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Request-Id': requestId });
  const meta = { requestId };
  const reply = (data: unknown, status = 200) => Response.json({ data, meta }, { status, headers });
  try {
    const method = methods[action];
    if (request.method !== method && !(method === 'GET' && request.method === 'HEAD')) throw invalidQuery();
    if (!request.headers.get('cookie')) throw new HttpFailure(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const dependencies = await load();
    const ownerId = (await readSession(dependencies, request.headers)).workspaceId;
    if (method !== 'GET' && request.headers.get('origin') !== dependencies.config.origin)
      throw new HttpFailure(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.');
    if (method === 'GET' && (request.body || Number(request.headers.get('content-length')) > 0 || request.headers.has('transfer-encoding')))
      throw invalidQuery();

    const service = projectService(dependencies.connection, ownerId, dependencies.config.secret);
    const query = new URL(request.url).searchParams;
    if (action === 'list') {
      if (query.size !== new Set(query.keys()).size) throw invalidQuery();
      const input = validate(listProjects, Object.fromEntries(query), invalidQuery);
      return Response.json({ ...await service.list(input), meta }, { headers });
    }
    if (query.size) throw invalidQuery();
    if (action === 'create') {
      const body = validate(createProject, await readJsonBody(request), invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await service.create(body, key);
      headers.set('Location', result.location);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      return reply(result.data, 201);
    }
    const target = validate(opaqueId, id, projectNotFound);
    if (action === 'draft-read') return reply(await getIdeaDraft(dependencies.connection, ownerId, target));
    if (action === 'draft-patch') {
      const patch = validate(draftPatch, await readJsonBody(request), invalidBody);
      return reply(await saveIdeaDraft(dependencies.connection, ownerId, target, patch));
    }
    if (action === 'read') return reply(await service.get(target));
    if (action === 'cleanup-status') {
      const job = await getCleanupJob(dependencies.connection.db, ownerId, target);
      if (!job) throw projectNotFound();
      return reply(job);
    }
    if (action === 'patch') return reply(await service.patch(target, validate(patchProject, await readJsonBody(request), invalidBody)));
    const body = validate(deleteProject, await readJsonBody(request), invalidBody);
    const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
    const result = await service.remove(target, body, key);
    headers.set('Location', result.location);
    if (result.replayed) headers.set('Idempotency-Replayed', 'true');
    return reply(result.data, 202);
  } catch (error) {
    const failure = error instanceof HttpFailure ? error
      : new HttpFailure(503, 'SERVICE_UNAVAILABLE', 'Project service is temporarily unavailable.');
    const pending = failure.code === 'COMMAND_IN_PROGRESS';
    if (pending) headers.set('Retry-After', '1');
    return Response.json({
      error: {
        code: failure.code, message: failure.message, requestId, retryable: pending || failure.status === 503,
        ...(failure.details ? { details: failure.details } : {})
      }
    }, { status: failure.status, headers });
  }
}
