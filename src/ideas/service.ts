import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Long, type ClientSession, type Document } from 'mongodb';
import { z } from 'zod';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { base, opaqueId, validateRecord, type ConversationRecord, type ProjectRecord } from '../db/records.ts';
import { commandRepository, projectRepository, readProjectDraft } from '../db/repositories.ts';
import { configSchema, draftPath } from '../projects/draft-model.ts';
import { saveIdeaDraft } from '../projects/drafts.ts';
import { projectNotFound } from '../projects/service.ts';
import { assertIdeasReady } from '../projects/setup.ts';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import { digest } from '../contracts/common.ts';
import { isAdmitted } from '../auth/engine.ts';
import { acceptedIdeas, brainstormRequest, selectRequest, ideasResult, operationError, suggestionsResponse } from './model.ts';
import { brainstormProvider, describeBrainstormFailure, type BrainstormInput, type BrainstormProvider, type ContextMessage } from './provider.ts';
import { reserveIdeaRate } from './rate.ts';

const recordBase = base.extend({ ownerId: opaqueId, projectId: opaqueId });
const inputSchema = z.object({ sourceDraftRevision: z.number().int().positive(), config: configSchema, prompt: z.string().min(1).max(4000),
  conversationId: opaqueId, context: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(24000) }).strict()).max(8),
  model: z.string().min(1).max(100), mode: z.enum(['live', 'fixture']), promptVersion: z.literal(1) }).strict();
const jobSchema = recordBase.extend({ type: z.literal('brainstorm'), state: z.enum(['queued', 'running', 'succeeded', 'failed', 'needs_input', 'cancelled']),
  revision: z.number().int().positive(), stage: z.enum(['queued', 'planning', 'finalize']), executionAttempt: z.literal(1), activeSlot: z.literal(true).optional(),
  inputSnapshot: inputSchema, inputHash: digest, deadlineAt: z.date(), progress: z.object({}).strict(), result: ideasResult.optional(),
  error: operationError.optional(), finishedAt: z.date().optional() }).superRefine((job, ctx) => {
  if (key(job.inputSnapshot) !== job.inputHash) ctx.addIssue({ code: 'custom', message: 'Brainstorm snapshot hash mismatch.' });
});
type Job = z.infer<typeof jobSchema>;
const messageSchema = recordBase.extend({ conversationId: opaqueId, sequence: z.instanceof(Long), role: z.enum(['user', 'assistant']),
  text: z.string().max(24000), jobId: opaqueId.optional(), messageKey: z.string().optional(), sourceStoryboardId: opaqueId.optional(), sourceVideoId: opaqueId.optional() });
type Message = z.infer<typeof messageSchema>;
const newId = (prefix: string) => `${prefix}_${randomUUID()}`;
const common = (ownerId: string, projectId: string, at: Date) => ({ schemaVersion: 1 as const, ownerId, projectId, createdAt: at, updatedAt: at });
const isActive = (job: Job) => job.state === 'queued' || job.state === 'running';
function jobView(job: Job) {
  return { id: job._id, projectId: job.projectId, type: job.type, state: job.state, revision: job.revision, stage: job.stage, attempt: job.executionAttempt,
    progress: { completedScenes: null, totalScenes: null, renderPercent: null }, result: job.result ?? null, error: job.error ?? null, inputRequest: null,
    actions: { cancel: false, retry: false }, sourceDraftRevision: job.inputSnapshot.sourceDraftRevision, mode: job.inputSnapshot.mode,
    createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null };
}
function safeError(jobId: string, code: string, message: string) { return { code, message, retryable: false, correlationId: jobId }; }
const invalidCursor = () => new HttpFailure(400, 'INVALID_CURSOR', 'Refresh the conversation.');
function cursor(secret: string, owner: string, project: string, conversation: string, sequence: number) {
  const payload = Buffer.from(JSON.stringify({ owner, project, conversation, sequence, expires: Date.now() + 86400000 })).toString('base64url');
  return payload + '.' + createHmac('sha256', secret).update('messages:v1:' + payload).digest('base64url');
}
function decodeCursor(value: string, secret: string, owner: string, project: string, conversation: string) {
  try {
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value) || value.length > 2048) throw Error();
    const [payload, signature] = value.split('.');
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(createHmac('sha256', secret).update('messages:v1:' + payload).digest('base64url')))) throw Error();
    const decoded = z.object({ owner: z.literal(owner), project: z.literal(project), conversation: z.literal(conversation), sequence: z.number().int().positive().safe(), expires: z.number().int() }).strict().parse(JSON.parse(Buffer.from(payload, 'base64url').toString()));
    if (decoded.expires <= Date.now()) throw Error();
    return decoded.sequence;
  } catch { throw invalidCursor(); }
}

export function ideaService(connection: DatabaseConnection, ownerId: string, secret: string, getProvider: () => BrainstormProvider = brainstormProvider) {
  const { db, client } = connection, projects = projectRepository(db, ownerId), commands = commandRepository(db, ownerId);
  const jobs = db.collection<Job>('jobs'), messages = db.collection<Message>('messages'), parents = db.collection<ProjectRecord>('projects');
  const scope = (projectId: string) => ({ ownerId, projectId });
  async function live(projectId: string, session: ClientSession) {
    const parent = await projects.find(projectId, session);
    if (!parent) throw projectNotFound();
    return parent;
  }
  async function findJob(jobId: string, session: ClientSession) {
    const row = await jobs.findOne({ _id: jobId, ownerId, type: 'brainstorm' }, { session });
    return row && validateRecord(jobSchema, row);
  }
  async function append(projectId: string, conversationId: string, role: 'user' | 'assistant', text: string, jobId: string, session: ClientSession, at: Date) {
    const conversation = await db.collection<ConversationRecord>('conversations').findOneAndUpdate({ ...scope(projectId), _id: conversationId, kind: 'project' }, {
      $inc: { nextSequence: Long.ONE }, $set: { updatedAt: at }
    }, { session, returnDocument: 'before' });
    if (!conversation) throw projectNotFound();
    await messages.insertOne(validateRecord(messageSchema, { ...common(ownerId, projectId, at), _id: newId('msg'), conversationId,
      sequence: conversation.nextSequence, role, text, jobId, messageKey: role }), { session });
  }
  async function finish(job: Job, session: ClientSession, outcome: { state: 'succeeded'; result: z.infer<typeof ideasResult>; usage?: object } |
    { state: 'failed' | 'needs_input' | 'cancelled'; error: z.infer<typeof operationError> }) {
    const at = new Date(), success = outcome.state === 'succeeded';
    const result = success ? { result: outcome.result } : { error: outcome.error };
    await jobs.updateOne({ _id: job._id, ...scope(job.projectId), state: job.state }, { $set: { ...result, state: outcome.state,
      stage: 'finalize', updatedAt: at, finishedAt: at }, $inc: { revision: 1 }, $unset: { activeSlot: '' } }, { session });
    await parents.updateOne({ _id: job.projectId, ownerId, activeJobId: job._id }, { $unset: { activeJobId: '' },
      $set: { 'flags.generating': false }, $inc: { contentRevision: Long.ONE }, $max: { updatedAt: at } }, { session });
    const stageState = success ? 'succeeded' : outcome.error.code === 'PROVIDER_OUTCOME_UNKNOWN' ? 'outcome_unknown' : outcome.state === 'cancelled' ? 'cancelled' : 'failed';
    const stageUpdate = { state: stageState, updatedAt: at, ...(!success ? { error: outcome.error } : {}) };
    await db.collection('jobStages').updateOne({ ...scope(job.projectId), jobId: job._id, stageKey: 'plan', state: 'request_started' },
      { $set: stageUpdate, $unset: { lease: '' } }, { session });
    await db.collection('stageAttempts').updateOne({ ...scope(job.projectId), jobId: job._id, state: 'request_started' },
      { $set: { ...stageUpdate, finishedAt: at, ...(success && outcome.usage ? { usage: outcome.usage } : {}) } }, { session });
    await db.collection('outbox').updateOne({ ...scope(job.projectId), aggregateId: job._id, state: 'pending' }, { $set: { state: 'sent', sentAt: at, updatedAt: at } }, { session });
    if (success) {
      const text = outcome.result.suggestions.map((idea, index) => `${index + 1}. ${idea.topic}\nHook: ${idea.hook}\nAngle: ${idea.angle}\nTakeaway: ${idea.takeaway}`).join('\n\n');
      await append(job.projectId, job.inputSnapshot.conversationId, 'assistant', [...text].slice(0, 12000).join(''), job._id, session, at);
    }
  }
  async function expire(job: Job, session: ClientSession) {
    if (isActive(job) && job.deadlineAt <= new Date()) {
      await finish(job, session, { state: 'failed', error: safeError(job._id, job.state === 'running' ? 'PROVIDER_OUTCOME_UNKNOWN' : 'JOB_EXPIRED',
        job.state === 'running' ? 'The provider response could not be confirmed. Review usage before requesting more ideas.' : 'The queued request expired before dispatch.') });
      return await findJob(job._id, session) ?? job;
    }
    return job;
  }
  return {
    async accept(projectId: string, input: z.infer<typeof brainstormRequest>, idempotencyKey: string) {
      return inTransaction(client, async session => {
        await assertIdeasReady(db, session);
        const parent = await live(projectId, session);
        const commandScope = `POST /api/projects/${projectId}/brainstorm`, requestHash = key(input);
        const previous = await commands.find(commandScope, idempotencyKey, session);
        if (previous) {
          if (previous.requestHash !== requestHash) throw new HttpFailure(409, 'IDEMPOTENCY_KEY_REUSED', 'Use a different key for a different request.');
          return { data: acceptedIdeas.parse(previous.responseBody), replayed: true };
        }
        if (parent.activeJobId) {
          const active = await findJob(parent.activeJobId, session);
          if (!active || isActive(await expire(active, session))) throw new HttpFailure(409, 'PROJECT_BUSY', 'A content operation is already running.');
        }
        const draft = await readProjectDraft(connection, ownerId, projectId, session);
        if (!draft) throw projectNotFound();
        if (draft.revision !== input.expectedDraftRevision) throw new HttpFailure(409, 'REVISION_CONFLICT', 'Save or reload the current draft.', { currentRevision: draft.revision, reloadUrl: draftPath(projectId) });
        const provider = getProvider();
        await reserveIdeaRate(db, session, secret, ownerId, 'brainstorm-minute', 10);
        await reserveIdeaRate(db, session, secret, 'global', `brainstorm-${provider.mode}-day`, provider.dailyLimit, 86400000);
        const rows = await messages.find({ ...scope(projectId), conversationId: parent.conversationId }, { session }).sort({ sequence: -1 }).limit(8).toArray();
        let remaining = 16000;
        const context: ContextMessage[] = [];
        for (const row of rows) {
          if (remaining <= 0) break;
          const text = [...validateRecord(messageSchema, row).text].slice(0, Math.min(6000, remaining)).join('');
          remaining -= [...text].length;
          context.unshift({ role: row.role, text });
        }
        const at = new Date(), jobId = newId('job'), eventId = newId('evt');
        const snapshot: BrainstormInput = { sourceDraftRevision: draft.revision, config: draft.config, prompt: input.prompt,
          conversationId: parent.conversationId, context, model: provider.model, mode: provider.mode, promptVersion: 1 };
        const job: Job = { ...common(ownerId, projectId, at), _id: jobId, type: 'brainstorm', state: 'queued', revision: 1,
          stage: 'queued', executionAttempt: 1, activeSlot: true, inputSnapshot: snapshot, inputHash: key(snapshot), deadlineAt: new Date(at.getTime() + 90_000), progress: {} };
        const changed = await parents.updateOne({ _id: projectId, ownerId, deletedAt: null, activeJobId: { $exists: false }, draftRevision: draft.revision }, {
          $set: { activeJobId: jobId, 'flags.generating': true }, $inc: { contentRevision: Long.ONE }, $max: { updatedAt: at }
        }, { session });
        if (!changed.matchedCount) throw new HttpFailure(409, 'PROJECT_BUSY', 'The project changed. Refresh before retrying.');
        await jobs.insertOne(validateRecord(jobSchema, job), { session });
        await append(projectId, parent.conversationId, 'user', input.prompt, jobId, session, at);
        await db.collection<Document & { _id: string }>('outbox').insertOne({ ...common(ownerId, projectId, at), _id: eventId, eventId, aggregateId: jobId,
          eventType: 'brainstorm.requested', payloadIds: { jobId, projectId }, state: 'pending', attempts: 0, availableAt: at }, { session });
        const data = { jobId, resource: null, state: 'queued' as const, statusUrl: `/api/jobs/${jobId}` };
        await commands.insert({ ...common(ownerId, projectId, at), _id: newId('cmd'), scope: commandScope, idempotencyKey, requestHash,
          state: 'accepted', responseStatus: 202, responseBody: data, resourceIds: [jobId] }, session);
        return { data, replayed: false };
      });
    },
    async dispatch(jobId: string) {
      const claim = await inTransaction(client, async session => {
        const job = await findJob(jobId, session);
        if (!job || job.state !== 'queued') return null;
        if ((await expire(job, session)).state !== 'queued') return null;
        const parent = await projects.find(job.projectId, session);
        if (!parent || parent.activeJobId !== jobId || !await isAdmitted(db, ownerId)) {
          await finish(job, session, { state: 'cancelled', error: safeError(jobId, 'ACCESS_DISABLED', 'The project or account is unavailable.') });
          return null;
        }
        let provider: BrainstormProvider;
        // The supported model IDs are provider-specific and disjoint. Comparing the
        // pinned model and mode prevents a queued job crossing providers after a switch.
        try { provider = getProvider(); if (provider.model !== job.inputSnapshot.model || provider.mode !== job.inputSnapshot.mode) throw Error(); }
        catch { await finish(job, session, { state: 'failed', error: safeError(jobId, 'AI_NOT_CONFIGURED', 'The approved provider configuration changed.') }); return null; }
        const at = new Date(), stageId = newId('stage'), attemptId = newId('attempt');
        // Fence against deletion and persist request-started before any network effect.
        const fenced = await parents.updateOne({ _id: job.projectId, ownerId, deletedAt: null, activeJobId: jobId }, { $inc: { contentRevision: Long.ONE } }, { session });
        if (!fenced.matchedCount) return null;
        await jobs.updateOne({ _id: jobId, ...scope(job.projectId), state: 'queued' }, { $set: { state: 'running', stage: 'planning', updatedAt: at }, $inc: { revision: 1 } }, { session });
        await db.collection<Document & { _id: string }>('jobStages').insertOne({ ...common(ownerId, job.projectId, at), _id: stageId, jobId, stageKey: 'plan', state: 'request_started',
          fingerprint: job.inputHash, currentAttemptId: attemptId, fence: Long.ONE, lease: { holder: attemptId, until: job.deadlineAt, fence: Long.ONE }, artifactIds: [] }, { session });
        await db.collection<Document & { _id: string }>('stageAttempts').insertOne({ ...common(ownerId, job.projectId, at), _id: attemptId, jobId, stageId, attemptNumber: 1, fence: Long.ONE,
          fingerprint: job.inputHash, state: 'request_started', outputKeys: [], artifactIds: [], startedAt: at }, { session });
        await db.collection('outbox').updateOne({ ...scope(job.projectId), aggregateId: jobId, state: 'pending' }, { $set: { state: 'sent', sentAt: at, updatedAt: at }, $inc: { attempts: 1 } }, { session });
        return { job, provider };
      });
      if (!claim) return;
      let generated: Awaited<ReturnType<BrainstormProvider['run']>> | undefined;
      let failure = safeError(jobId, 'PROVIDER_OUTCOME_UNKNOWN', 'The provider request could not be confirmed. Review usage before trying again.');
      // Recheck admission immediately before dispatch, without retrying an uncertain call.
      if (await isAdmitted(db, ownerId) && await projects.find(claim.job.projectId)) {
        try { const result = await claim.provider.run(claim.job.inputSnapshot); generated = { ...result, ...suggestionsResponse.parse({ suggestions: result.suggestions }) }; }
        catch (error) {
          const diagnostic = describeBrainstormFailure(error);
          failure = safeError(jobId, diagnostic.code, diagnostic.message);
        }
      } else failure = safeError(jobId, 'ACCESS_DISABLED', 'The project or account is unavailable.');
      await inTransaction(client, async session => {
        const current = await findJob(jobId, session);
        if (!current || current.state !== 'running') return;
        if ((await expire(current, session)).state !== 'running') return;
        const parent = await projects.find(current.projectId, session);
        if (!parent || parent.activeJobId !== jobId || !await isAdmitted(db, ownerId)) {
          await finish(current, session, { state: 'cancelled', error: safeError(jobId, 'ACCESS_DISABLED', 'The project or account is unavailable.') }); return;
        }
        if (generated) await finish(current, session, { state: 'succeeded', result: { kind: 'ideas', suggestions: generated.suggestions.map(idea => ({ ...idea, id: newId('idea') })) }, usage: generated.usage });
        else await finish(current, session, { state: failure.code === 'PROVIDER_RESPONSE_INVALID' ? 'needs_input' : 'failed', error: failure });
      });
    },
    async job(jobId: string) {
      return inTransaction(client, async session => {
        const job = await findJob(jobId, session);
        if (!job) return null;
        await live(job.projectId, session);
        await reserveIdeaRate(db, session, secret, ownerId, 'job-poll', 60);
        return jobView(await expire(job, session));
      });
    },
    async list(projectId: string, conversationId: string, limit: number, position?: string) {
      return inTransaction(client, async session => {
        await assertIdeasReady(db, session);
        const parent = await live(projectId, session);
        if (parent.conversationId !== conversationId) throw projectNotFound();
        const after = position ? decodeCursor(position, secret, ownerId, projectId, conversationId) : 0;
        const rows = await messages.find({ ...scope(projectId), conversationId, sequence: { $gt: Long.fromNumber(after) } }, { session }).sort({ sequence: 1 }).limit(limit + 1).toArray();
        const data = [];
        for (const row of rows.slice(0, limit)) {
          const message = validateRecord(messageSchema, row);
          const job = message.jobId ? await findJob(message.jobId, session) : null;
          data.push({ id: message._id, conversationId, sequence: message.sequence.toNumber(), role: message.role, text: message.text,
            sourceStoryboardId: message.sourceStoryboardId ?? null, sourceVideoId: message.sourceVideoId ?? null, jobId: message.jobId ?? null,
            createdAt: message.createdAt.toISOString(), job: job ? jobView(await expire(job, session)) : null });
        }
        const hasMore = rows.length > limit;
        let available = true;
        try { getProvider(); } catch { available = false; }
        return { data, page: { hasMore, nextCursor: hasMore ? cursor(secret, ownerId, projectId, conversationId, data.at(-1)!.sequence) : null }, assistantAvailable: available };
      });
    },
    async select(projectId: string, input: z.infer<typeof selectRequest>) {
      return inTransaction(client, async session => {
        await assertIdeasReady(db, session);
        await live(projectId, session);
        const job = await findJob(input.jobId, session);
        const idea = job?.projectId === projectId && job.state === 'succeeded' && job.result?.suggestions.find(candidate => candidate.id === input.ideaId);
        if (!idea) throw projectNotFound();
        return saveIdeaDraft(connection, ownerId, projectId, { expectedRevision: input.expectedDraftRevision, changes: { config: { topic: idea.topic } } }, session);
      });
    }
  };
}
