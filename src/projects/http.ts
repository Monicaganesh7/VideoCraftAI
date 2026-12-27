import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { readSession, type AuthDependencies } from '../auth/http.ts';
import { authDependencies } from '../auth/runtime.ts';
import { opaqueId } from '../db/records.ts';
import { HttpFailure, readJsonBody } from '../http/request.ts';
import { getCleanupJob } from './cleanup.ts';
import { createProject, deleteProject, idempotencyKey, listProjects, patchProject } from './contracts.ts';
import { projectNotFound, projectService } from './service.ts';
import { draftPatch } from './draft-model.ts';
import { getIdeaDraft, saveIdeaDraft } from './drafts.ts';
import { ideaService } from '../ideas/service.ts';
import { brainstormRequest, selectRequest } from '../ideas/model.ts';
import { voiceCatalog, grantVoiceSample } from '../ideas/voices.ts';
import { grantAsset } from '../storage/grants.ts';
import { DatabaseError } from '../db/config.ts';
import { storyboardService } from '../storyboards/service.ts';
import { approvalRequest, revisionRequest, applyRequest, generateRequest, listStoryboards } from '../storyboards/model.ts';

type ProjectAction = 'list' | 'create' | 'read' | 'patch' | 'delete' | 'cleanup-status' | 'draft-read' | 'draft-patch' | 'messages' | 'brainstorm' | 'idea-select' | 'voices' | 'voice-grant'
  | 'storyboard-generate' | 'storyboard-list' | 'storyboard-read' | 'storyboard-apply' | 'storyboard-approve' | 'storyboard-revise';
const methods = {
  list: 'GET', create: 'POST', read: 'GET', patch: 'PATCH', delete: 'DELETE', 'cleanup-status': 'GET',
  'draft-read': 'GET', 'draft-patch': 'PATCH', messages: 'GET', brainstorm: 'POST', 'idea-select': 'POST', voices: 'GET', 'voice-grant': 'POST',
  'storyboard-generate': 'POST', 'storyboard-list': 'GET', 'storyboard-read': 'GET', 'storyboard-apply': 'POST', 'storyboard-approve': 'POST', 'storyboard-revise': 'POST'
};
const invalidQuery = () => new HttpFailure(400, 'INVALID_QUERY', 'Check the request query.');
const invalidBody = () => new HttpFailure(422, 'VALIDATION_FAILED', 'Review the request fields and required preconditions.');

function validate<T extends z.ZodTypeAny>(schema: T, value: unknown, failure: () => HttpFailure): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw failure();
  return result.data;
}

export async function handleProject(request: Request, action: ProjectAction, id?: string,
  load: () => Promise<AuthDependencies> = authDependencies, schedule: (work: () => Promise<void>) => void = () => {}) {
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
    const ideas = ideaService(dependencies.connection, ownerId, dependencies.config.secret);
    const storyboards = storyboardService(dependencies.connection, ownerId, dependencies.config.secret);
    const query = new URL(request.url).searchParams;
    if (action === 'list') {
      if (query.size !== new Set(query.keys()).size) throw invalidQuery();
      const input = validate(listProjects, Object.fromEntries(query), invalidQuery);
      return Response.json({ ...await service.list(input), meta }, { headers });
    }
    if (action === 'messages') {
      if (query.size !== new Set(query.keys()).size) throw invalidQuery();
      const target = validate(opaqueId, id, projectNotFound);
      const input = validate(z.object({ conversationId: opaqueId, limit: z.string().regex(/^([1-9]|[1-4][0-9]|50)$/).default('20').transform(Number), cursor: z.string().max(2048).optional() }).strict(), Object.fromEntries(query), invalidQuery);
      const result = await ideas.list(target, input.conversationId, input.limit, input.cursor);
      for (const row of result.data) if (row.job?.state === 'queued') schedule(() => ideas.dispatch(row.job!.id));
      return Response.json({ ...result, meta }, { headers });
    }
    if (action === 'storyboard-list') {
      if (query.size !== new Set(query.keys()).size) throw invalidQuery();
      const target = validate(opaqueId, id, projectNotFound);
      const input = validate(listStoryboards, Object.fromEntries(query), invalidQuery);
      return Response.json({ ...await storyboards.list(target, input.limit, input.cursor), meta }, { headers });
    }
    if (query.size) throw invalidQuery();
    if (action === 'voices') return reply(await voiceCatalog(dependencies.connection.db));
    if (action === 'create') {
      const body = validate(createProject, await readJsonBody(request), invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await service.create(body, key);
      headers.set('Location', result.location);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      return reply(result.data, 201);
    }
    const target = validate(opaqueId, id, projectNotFound);
    if (action === 'storyboard-read') return reply(await storyboards.read(target));
    if (action === 'storyboard-approve') {
      const body = validate(approvalRequest, await readJsonBody(request), invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await storyboards.approve(target, body, key);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      return reply(result.data);
    }
    if (action === 'storyboard-generate' || action === 'storyboard-revise') {
      const input = await readJsonBody(request);
      const body = action === 'storyboard-revise' ? validate(revisionRequest, input, invalidBody)
        : validate(generateRequest, input, invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await storyboards.accept(target, body, key);
      headers.set('Location', result.data.statusUrl);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      schedule(() => storyboards.dispatch(result.data.jobId));
      return reply(result.data, 202);
    }
    if (action === 'storyboard-apply') {
      const body = validate(applyRequest, await readJsonBody(request), invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await storyboards.apply(target, body, key);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      return reply(result.data);
    }
    if (action === 'brainstorm') {
      const body = validate(brainstormRequest, await readJsonBody(request), invalidBody);
      const key = validate(idempotencyKey, request.headers.get('idempotency-key'), invalidBody);
      const result = await ideas.accept(target, body, key);
      headers.set('Location', result.data.statusUrl);
      if (result.replayed) headers.set('Idempotency-Replayed', 'true');
      schedule(() => ideas.dispatch(result.data.jobId));
      return reply(result.data, 202);
    }
    if (action === 'idea-select') return reply(await ideas.select(target, validate(selectRequest, await readJsonBody(request), invalidBody)));
    if (action === 'voice-grant') {
      const { purpose } = validate(z.object({ purpose: z.enum(['preview','download']) }).strict(), await readJsonBody(request), invalidBody);
      if (purpose === 'preview' && target.startsWith('sample_'))
        return reply(await grantVoiceSample(dependencies.connection, ownerId, target, dependencies.config.secret));
      return reply(await grantAsset(dependencies.connection, ownerId, target, purpose, dependencies.config.secret));
    }
    if (action === 'draft-read') return reply(await getIdeaDraft(dependencies.connection, ownerId, target));
    if (action === 'draft-patch') {
      const patch = validate(draftPatch, await readJsonBody(request), invalidBody);
      return reply(await saveIdeaDraft(dependencies.connection, ownerId, target, patch));
    }
    if (action === 'read') return reply(await service.get(target));
    if (action === 'cleanup-status') {
      const brainstorm = await ideas.job(target);
      if (brainstorm) {
        if (brainstorm.state === 'queued') schedule(() => ideas.dispatch(target));
        return reply(brainstorm);
      }
      const storyboard = await storyboards.job(target);
      if (storyboard) {
        if (storyboard.state === 'queued') schedule(() => storyboards.dispatch(target));
        return reply(storyboard);
      }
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
    const failure = error instanceof HttpFailure ? error : error instanceof DatabaseError && error.code === 'IDEA_SETUP_REQUIRED'
      ? new HttpFailure(503, 'IDEA_SETUP_REQUIRED', 'The creative assistant and voice catalog require operator setup.')
      : new HttpFailure(503, 'SERVICE_UNAVAILABLE', 'Project service is temporarily unavailable.');
    const pending = failure.code === 'COMMAND_IN_PROGRESS';
    if (pending) headers.set('Retry-After', '1');
    if (failure.status === 429 && typeof failure.details?.retryAfter === 'number') headers.set('Retry-After', String(failure.details.retryAfter));
    return Response.json({
      error: {
        code: failure.code, message: failure.message, requestId, retryable: pending || failure.status === 503,
        ...(failure.details ? { details: failure.details } : {})
      }
    }, { status: failure.status, headers });
  }
}
