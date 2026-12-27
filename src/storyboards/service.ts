import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Long, type ClientSession, type Document } from 'mongodb';
import { z } from 'zod';
import { isAdmitted } from '../auth/engine.ts';
import { digest } from '../contracts/common.ts';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { base, draftRecordSchema, engineContentSchema, int, opaqueId, toEngineInput, validateRecord, type ProjectRecord } from '../db/records.ts';
import { commandRepository, projectRepository, readProjectDraft, replaceProjectDraft } from '../db/repositories.ts';
import { HttpFailure } from '../http/request.ts';
import { ideaService } from '../ideas/service.ts';
import { changedScenes, revisionFixture, validateRevision, type RevisionPlanner } from './revisions.ts';
import { operationError } from '../ideas/model.ts';
import { reserveIdeaRate } from '../ideas/rate.ts';
import { key } from '../pipeline/hash.ts';
import { jobPath } from '../projects/contracts.ts';
import { configSchema, draftPath } from '../projects/draft-model.ts';
import { draftView } from '../projects/drafts.ts';
import { expirePlanningSlot, newPlanningId, planningError, recordPlanningFinish, recordPlanningStart } from '../projects/planning-journal.ts';
import { projectNotFound } from '../projects/service.ts';
import { paidStoryboardSettlementReady, reviewsReady, storyboardsReady } from '../projects/setup.ts';
import { approvalView, revisionRequest, type approvalRequest, acceptedStoryboard, storyboardResult, storyboardSummary, type applyRequest, type generateRequest } from './model.ts';
import { pacingIssues, estimatedSeconds, promptVersion, readGeneratedStoryboard, registryVersion, storyboardHashes, StoryboardValidationError } from './planner.ts';
import { publicPilotBrief, storyboardProvider, StoryboardProviderError, type StoryboardProvider } from './provider.ts';
import { bindPaidStoryboardAttempt, closePaidStoryboardBudget, holdPaidStoryboard, livePermitScope, observePaidStoryboard, paidHoldMatches } from './paid-budget.ts';
import type { PaidObservation } from './paid-evidence.ts';
import { storyboardDailyLimit } from './limits.ts';

const recordBase = base.extend({ ownerId: opaqueId, projectId: opaqueId });
const contextMessage = z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(12000) }).strict();
const snapshotSchema = z.object({
  sourceDraftRevision: int.min(1), config: configSchema, context: z.array(contextMessage).max(8), model: z.string().min(1).max(100),
  mode: z.enum(['live', 'fixture']), promptVersion: z.literal(promptVersion), registryVersion: z.literal(registryVersion),
  revision: revisionRequest.omit({ expectedDraftRevision: true }).optional(), permitHash: digest.optional(), parentId: opaqueId.optional()
}).strict();
const jobSchema = recordBase.extend({
  type: z.enum(['storyboard', 'revision']), state: z.enum(['queued', 'running', 'succeeded', 'failed', 'needs_input', 'cancelled']),
  revision: int.min(1), stage: z.enum(['queued', 'planning', 'finalize']), executionAttempt: z.literal(1), activeSlot: z.literal(true).optional(),
  inputSnapshot: snapshotSchema, inputHash: digest, deadlineAt: z.date(), progress: z.object({}).strict(),
  result: storyboardResult.optional(), error: operationError.optional(), finishedAt: z.date().optional()
}).refine(job => {
  const snapshot = job.inputSnapshot;
  return key(snapshot) === job.inputHash && (job.type === 'revision'
    ? snapshot.mode === 'fixture' && snapshot.model === 'revision-fixture-v1' && !snapshot.permitHash &&
      snapshot.revision?.source.id === snapshot.parentId && Boolean(snapshot.revision)
    : !snapshot.revision);
}, 'Storyboard snapshot hash mismatch.');
type Job = z.infer<typeof jobSchema>;
const recordSchema = recordBase.extend({
  sourceDraftRevision: int.min(1), parentId: opaqueId.optional(), content: engineContentSchema, contentHash: digest, storyHash: digest,
  canonicalizationVersion: z.literal(1), state: storyboardSummary.shape.state, estimatedDurationSeconds: storyboardSummary.shape.estimatedDurationSeconds,
  warnings: storyboardSummary.shape.warnings, changedSceneIds: storyboardSummary.shape.changedSceneIds,
  changeSummary: storyboardSummary.shape.changeSummary.unwrap().optional(), approvalId: opaqueId.optional(), createdByJobId: opaqueId.optional(),
  plannerConfig: z.object({ provider: z.enum(['openrouter', 'fixture']), model: z.string().min(1).max(100),
    promptVersion: z.literal(promptVersion), registryVersion: z.literal(registryVersion) }).strict()
}).refine(record => {
  const hashes = storyboardHashes(record.content);
  return hashes.contentHash === record.contentHash && hashes.storyHash === record.storyHash &&
    estimatedSeconds(record.content) === record.estimatedDurationSeconds;
}, 'Storyboard hash or duration mismatch.');
type Storyboard = z.infer<typeof recordSchema>;
const approvalSchema = recordBase.extend({
  kind: z.literal('story'), subjectId: opaqueId, subjectHash: digest, reviewedContentHash: digest,
  reviewedDraftRevision: int.min(1), reviewedDraftHash: digest, approvedBy: opaqueId, approvedAt: z.date(),
  reason: approvalView.shape.reason, inheritedFromApprovalId: opaqueId.optional()
}).refine(record => record.approvedBy === record.ownerId &&
  (record.reason === 'visual_inheritance') === Boolean(record.inheritedFromApprovalId));

function reviewView(record: z.infer<typeof approvalSchema>) {
  return approvalView.parse({
    id: record._id, storyboardId: record.subjectId, reviewedDraftRevision: record.reviewedDraftRevision,
    reviewedDraftHash: record.reviewedDraftHash, approvedAt: record.approvedAt.toISOString(), reason: record.reason
  });
}

const applicationSchema = recordBase.extend({
  storyboardId: opaqueId, revision: int.min(1), config: configSchema, contentHash: digest, stale: z.boolean(),
  validation: draftRecordSchema.innerType().shape.validation, draftUpdatedAt: z.date()
});
type Outcome = { state: 'succeeded'; result: z.infer<typeof storyboardResult>; usage?: object } |
  { state: 'failed' | 'needs_input' | 'cancelled'; error: z.infer<typeof operationError>; usage?: object };

const cursorSchema = z.object({ ownerId: opaqueId, projectId: opaqueId, at: z.string().datetime(), id: opaqueId, expires: z.number().int() }).strict();
const active = (job: Job) => job.state === 'queued' || job.state === 'running';

function summary(record: Storyboard) {
  return storyboardSummary.parse({
    id: record._id, projectId: record.projectId, title: record.content.title, parentId: record.parentId ?? null,
    sourceDraftRevision: record.sourceDraftRevision, state: record.state, contentHash: record.contentHash, storyHash: record.storyHash,
    warnings: record.warnings, estimatedDurationSeconds: record.estimatedDurationSeconds, changedSceneIds: record.changedSceneIds,
    changeSummary: record.changeSummary ?? null, approvalId: record.approvalId ?? null, createdAt: record.createdAt.toISOString(),
    mode: record.plannerConfig.provider === 'fixture' ? 'fixture' : 'live'
  });
}
function jobView(job: Job) {
  return {
    id: job._id, projectId: job.projectId, type: job.type, state: job.state, revision: job.revision, stage: job.stage,
    attempt: job.executionAttempt, progress: { completedScenes: null, totalScenes: null, renderPercent: null },
    result: job.result ?? null, error: job.error ?? null,
    inputRequest: job.state === 'needs_input' ? { code: 'STORYBOARD_INVALID', message: job.error!.message, sceneIds: [], candidateStoryboardId: null } : null,
    actions: { cancel: false, retry: false }, sourceDraftRevision: job.inputSnapshot.sourceDraftRevision, mode: job.inputSnapshot.mode,
    createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null
  };
}

export function storyboardService(connection: DatabaseConnection, ownerId: string, secret: string,
  getProvider: () => StoryboardProvider = storyboardProvider, planRevision: RevisionPlanner = revisionFixture) {
  const { db, client } = connection, projects = projectRepository(db, ownerId), commands = commandRepository(db, ownerId);
  const parents = db.collection<ProjectRecord>('projects'), jobs = db.collection<Job>('jobs'), candidates = db.collection<Storyboard>('storyboards');
  const messages = ideaService(connection, ownerId, secret);
  const fixture = { model: 'revision-fixture-v1', mode: 'fixture' } as const;
  const approvals = db.collection<z.infer<typeof approvalSchema>>('approvals');
  const applications = db.collection<z.infer<typeof applicationSchema>>('storyboardApplications');
  const scope = (projectId: string) => ({ ownerId, projectId });
  const common = (projectId: string, at: Date) => ({ ...scope(projectId), schemaVersion: 1 as const, createdAt: at, updatedAt: at });
  const sign = (payload: string) => createHmac('sha256', secret).update('storyboard-history:v1:' + payload).digest('base64url');

  async function live(projectId: string, session?: ClientSession) {
    const parent = await projects.find(projectId, session);
    if (!parent) throw projectNotFound();
    return parent;
  }
  async function findJob(jobId: string, session: ClientSession) {
    const row = await jobs.findOne({ _id: jobId, ownerId, type: { $in: ['storyboard', 'revision'] } }, { session });
    return row && validateRecord(jobSchema, row);
  }
  async function sourceVersion(projectId: string, id: string, session: ClientSession) {
    const row = await candidates.findOne({ ...scope(projectId), _id: id }, { session });
    if (!row) throw projectNotFound();
    return validateRecord(recordSchema, row);
  }
  async function requireReviews(session: ClientSession) {
    if (!await reviewsReady(db, session))
      throw new HttpFailure(503, 'STORYBOARD_SETUP_REQUIRED', 'Ask the operator to complete storyboard review setup.');
  }
  async function requireSetup(session: ClientSession) {
    if (!await storyboardsReady(db, session))
      throw new HttpFailure(503, 'STORYBOARD_SETUP_REQUIRED', 'Storyboard generation requires operator setup.');
  }
  function approvedProvider(projectId: string) {
    const provider = getProvider();
    if (provider.mode === 'live' && (provider.pilot?.ownerId !== ownerId || provider.pilot?.projectId !== projectId))
      throw new HttpFailure(503, 'STORYBOARD_UNAVAILABLE', 'Storyboard generation is awaiting owner approval for this project.');
    return provider;
  }
  function decodeCursor(cursor: string, projectId: string) {
    try {
      if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor)) throw Error();
      const [payload, signature] = cursor.split('.');
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) throw Error();
      const decoded = cursorSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
      if (decoded.ownerId !== ownerId || decoded.projectId !== projectId || decoded.expires <= Date.now()) throw Error();
      return { $or: [{ createdAt: { $lt: new Date(decoded.at) } }, { createdAt: new Date(decoded.at), _id: { $lt: decoded.id } }] };
    } catch { throw new HttpFailure(400, 'INVALID_CURSOR', 'Refresh storyboard history to continue.'); }
  }
  async function finish(job: Job, session: ClientSession, outcome: Outcome) {
    const at = new Date();
    const fields = outcome.state === 'succeeded' ? { result: outcome.result } : { error: outcome.error };
    await jobs.updateOne({ _id: job._id, ...scope(job.projectId), state: job.state }, {
      $set: { ...fields, state: outcome.state, stage: 'finalize', updatedAt: at, finishedAt: at }, $inc: { revision: 1 }, $unset: { activeSlot: '' }
    }, { session });
    await recordPlanningFinish(db, job, session, at, outcome);
  }
  async function checkExpiry(job: Job, session: ClientSession) {
    if (active(job) && job.deadlineAt <= new Date() && await expirePlanningSlot(db, ownerId, job.projectId, job._id, session))
      return (await findJob(job._id, session))!;
    return job;
  }
  async function replay(projectId: string, action: string, idempotencyKey: string, requestHash: string, session: ClientSession) {
    const record = await commands.find(action, idempotencyKey, session);
    if (!record) return null;
    if (record.projectId !== projectId || record.requestHash !== requestHash)
      throw new HttpFailure(409, 'IDEMPOTENCY_KEY_REUSED', 'Use a different key for a different request.');
    return record.responseBody;
  }
  async function draftAt(projectId: string, revision: number, session: ClientSession) {
    const draft = await readProjectDraft(connection, ownerId, projectId, session);
    if (!draft) throw projectNotFound();
    if (draft.revision !== revision) throw new HttpFailure(409, 'REVISION_CONFLICT', 'Save or reload the current draft.', {
      currentRevision: draft.revision, reloadUrl: draftPath(projectId)
    });
    return draft;
  }
  async function recentContext(projectId: string, conversationId: string, session: ClientSession, sourceStoryboardId?: string) {
    const rows = await db.collection('messages').find({ ...scope(projectId), conversationId, ...(sourceStoryboardId ? { sourceStoryboardId } : {}) }, {
      session, projection: { _id: 0, role: 1, text: 1 }
    }).sort({ sequence: -1 }).limit(8).toArray();
    const context: z.infer<typeof contextMessage>[] = [];
    let remaining = 8000;
    for (const row of rows) {
      if (!remaining) break;
      const text = [...row.text].slice(0, Math.min(remaining, 2000)).join('');
      remaining -= [...text].length;
      if (text) context.unshift(contextMessage.parse({ role: row.role, text }));
    }
    return context;
  }
  return {
    async accept(projectId: string, input: z.infer<typeof generateRequest> | z.infer<typeof revisionRequest>, idempotencyKey: string) {
      return inTransaction(client, async session => {
        const parent = await live(projectId, session);
        await requireSetup(session);
        const revision = 'source' in input ? revisionRequest.omit({ expectedDraftRevision: true }).parse({
          source: input.source, instruction: input.instruction, ...(input.sceneId ? { sceneId: input.sceneId } : {})
        }) : undefined;
        const type = revision ? 'revision' : 'storyboard';
        const action = `POST /api/projects/${projectId}/${revision ? 'revisions' : 'storyboards'}`, requestHash = key(input);
        const previous = await replay(projectId, action, idempotencyKey, requestHash, session);
        if (previous) return { data: acceptedStoryboard.parse(previous), replayed: true };
        if (parent.activeJobId && !await expirePlanningSlot(db, ownerId, projectId, parent.activeJobId, session))
          throw new HttpFailure(409, 'PROJECT_BUSY', 'A content operation is already running.');
        const draft = await draftAt(projectId, input.expectedDraftRevision, session);
        if (!draft.config.topic.trim() && !draft.config.script.trim())
          throw new HttpFailure(422, 'STORYBOARD_BRIEF_REQUIRED', 'Save a topic or script in Idea before generating a storyboard.');
        try { toEngineInput(draft.config); }
        catch { throw new HttpFailure(422, 'STORYBOARD_BRIEF_REQUIRED', 'Shorten the saved Idea fields to fit the storyboard engine limits.'); }
        if (revision) {
          await requireReviews(session);
          const source = await sourceVersion(projectId, revision.source.id, session);
          if (source.contentHash !== revision.source.hash || key(toEngineInput(draft.config)) !== key(source.content.input))
            throw new HttpFailure(409, 'CONTENT_HASH_CHANGED', 'Review the source version and current Idea settings.');
          if (revision.sceneId && !source.content.scenes.some(scene => scene.id === revision.sceneId))
            throw new HttpFailure(422, 'VALIDATION_FAILED', 'Select a scene in the source version.');
        }
        const provider = revision ? null : approvedProvider(projectId);
        const pilot = provider?.pilot;
        if (pilot && !publicPilotBrief(draft.config))
          throw new HttpFailure(422, 'PILOT_BRIEF_REQUIRED', 'Use the predefined public 30-second brief to evaluate this provider.');
        if (pilot && await commands.find(livePermitScope, pilot.permit, session))
          throw new HttpFailure(409, 'PILOT_PERMIT_USED', 'This one-request approval has already been used.');
        const paidQuote = provider?.paidQuote?.(draft.config);
        if (('paidQuoteHash' in input ? input.paidQuoteHash : undefined) !== paidQuote?.requestHash)
          throw new HttpFailure(409, 'PAID_QUOTE_REQUIRED', 'Review and approve the current paid estimate before generating.');
        const jobId = newPlanningId('job');
        if (paidQuote && provider) await holdPaidStoryboard(db, session, jobId, provider.model, paidQuote);
        await reserveIdeaRate(db, session, secret, ownerId, 'storyboard-minute', 3);
        // Keep the existing live bucket for free pilots so an already-used slot stays used.
        const { mode, model } = provider ?? fixture;
        const dailyAction = paidQuote ? 'storyboard-paid-day' : `storyboard-${mode}-day`;
        await reserveIdeaRate(db, session, secret, 'global', dailyAction,
          pilot ? storyboardDailyLimit(paidQuote ? 'paid' : 'free') : 20, 86400000);
        const context = mode === 'fixture' ? await recentContext(projectId, parent.conversationId, session, revision?.source.id) : [];
        const inputSnapshot = snapshotSchema.parse({
          sourceDraftRevision: draft.revision, config: draft.config, context, model, mode,
          promptVersion, registryVersion, ...(pilot ? { permitHash: key(pilot.permit) } : {}),
          ...(revision ? { revision, parentId: revision.source.id }
            : parent.currentStoryboardId ? { parentId: parent.currentStoryboardId } : {})
        });
        const at = new Date(), eventId = newPlanningId('evt');
        const updated = await parents.updateOne({ _id: projectId, ownerId, deletedAt: null, activeJobId: { $exists: false }, draftRevision: draft.revision }, {
          $set: { activeJobId: jobId, 'flags.generating': true }, $inc: { contentRevision: Long.ONE }, $max: { updatedAt: at }
        }, { session });
        if (!updated.matchedCount) throw new HttpFailure(409, 'PROJECT_BUSY', 'A content operation is already running.');
        const job = validateRecord(jobSchema, { ...common(projectId, at), _id: jobId, type, state: 'queued', revision: 1,
          stage: 'queued', executionAttempt: 1, activeSlot: true, inputSnapshot, inputHash: key(inputSnapshot),
          deadlineAt: new Date(at.getTime() + 150_000), progress: {} });
        await jobs.insertOne(job, { session });
        if (revision) await messages.append(projectId, parent.conversationId, 'user', revision.instruction, jobId, session, at, revision.source.id);
        await db.collection<Document & { _id: string }>('outbox').insertOne({
          ...common(projectId, at), _id: eventId, eventId, aggregateId: jobId, eventType: type + '.requested',
          payloadIds: { jobId, projectId }, state: 'pending', attempts: 0, availableAt: at
        }, { session });
        const data = acceptedStoryboard.parse({ jobId, resource: null, state: 'queued', statusUrl: jobPath(jobId) });
        const receipt = { ...common(projectId, at), state: 'accepted' as const, requestHash, resourceIds: [jobId], responseStatus: 202, responseBody: data };
        await commands.insert({ ...receipt, _id: newPlanningId('cmd'), scope: action, idempotencyKey }, session);
        if (pilot) await commands.insert({ ...receipt, _id: newPlanningId('cmd'), scope: livePermitScope, idempotencyKey: pilot.permit,
          responseBody: paidQuote ? { paidRequestHash: paidQuote.requestHash, estimateMicros: paidQuote.estimateMicros } : {} }, session);
        return { data, replayed: false };
      });
    },

    async dispatch(jobId: string) {
      const claim = await inTransaction(client, async session => {
        const job = await findJob(jobId, session);
        if (!job || job.state !== 'queued' || (await checkExpiry(job, session)).state !== 'queued') return null;
        const project = await projects.find(job.projectId, session);
        if (project?.activeJobId !== jobId || !await isAdmitted(db, ownerId)) {
          await finish(job, session, { state: 'cancelled', error: planningError(jobId, 'ACCESS_DISABLED', 'The project or account is unavailable.') });
          return null;
        }
        let provider: StoryboardProvider | null;
        try {
          provider = job.type === 'revision' ? null : approvedProvider(job.projectId);
          if ((provider ?? fixture).model !== job.inputSnapshot.model || (provider ?? fixture).mode !== job.inputSnapshot.mode ||
              (provider?.pilot ? key(provider.pilot.permit) : undefined) !== job.inputSnapshot.permitHash) throw Error();
          if (provider?.paidQuote) {
            const quote = provider.paidQuote(job.inputSnapshot.config);
            const receipt = provider.pilot && await commands.find(livePermitScope, provider.pilot.permit, session);
            if (!receipt || receipt.projectId !== job.projectId || !receipt.resourceIds.includes(jobId) ||
                receipt.responseBody.paidRequestHash !== quote.requestHash || receipt.responseBody.estimateMicros !== quote.estimateMicros ||
                !await paidHoldMatches(db, session, jobId, provider.model, quote)) throw Error();
          }
        } catch {
          await finish(job, session, { state: 'failed', error: planningError(jobId, 'STORYBOARD_UNAVAILABLE', 'The approved provider configuration changed.') });
          return null;
        }
        const at = new Date();
        const fence = await parents.updateOne({ _id: job.projectId, ownerId, deletedAt: null, activeJobId: jobId },
          { $inc: { contentRevision: Long.ONE } }, { session });
        if (!fence.matchedCount) return null;
        await jobs.updateOne({ _id: jobId, ...scope(job.projectId), state: 'queued' },
          { $set: { state: 'running', stage: 'planning', updatedAt: at }, $inc: { revision: 1 } }, { session });
        const attemptId = await recordPlanningStart(db, job, session, at);
        if (provider?.paidQuote) await bindPaidStoryboardAttempt(db, session, jobId, attemptId, at);
        const source = job.inputSnapshot.revision && await sourceVersion(job.projectId, job.inputSnapshot.revision.source.id, session);
        return { job, provider, attemptId, source };
      });
      if (!claim) return;
      const { job, provider, attemptId, source } = claim, snapshot = job.inputSnapshot;
      let outcome: Outcome;
      let candidate: Storyboard | undefined;
      let paidObservation: PaidObservation | undefined;
      try {
        const canSend = async () => await isAdmitted(db, ownerId) && (await projects.find(job.projectId))?.activeJobId === jobId;
        if (!await canSend())
          throw new StoryboardProviderError('ACCESS_DISABLED', 'The project or account is unavailable.');
        const { output, usage, paidObservation: observed } = provider
          ? await provider.run(snapshot.config, snapshot.context, job.deadlineAt.getTime(), canSend)
          : { output: null, usage: undefined, paidObservation: undefined };
        paidObservation = observed;
        try {
          const revision = snapshot.revision;
          if (revision && source?.contentHash !== revision.source.hash)
            throw new StoryboardValidationError('The source version changed.');
          const { content, changedSceneIds } = revision && source
            ? validateRevision(await planRevision(structuredClone(source.content), revision, snapshot.context), source.content, revision.sceneId)
            : { content: readGeneratedStoryboard(output, snapshot.config), changedSceneIds: [] };
          const at = new Date(), id = newPlanningId('stb');
          candidate = validateRecord(recordSchema, {
            ...common(job.projectId, at), _id: id, ...(snapshot.parentId ? { parentId: snapshot.parentId } : {}),
            sourceDraftRevision: snapshot.sourceDraftRevision, content, ...storyboardHashes(content), canonicalizationVersion: 1,
            state: 'review_ready', estimatedDurationSeconds: estimatedSeconds(content), warnings: content.warnings.map(message =>
              ({ path: 'content.warnings', code: 'PLANNER_NOTE', message })), changedSceneIds, createdByJobId: jobId,
            ...(revision ? { changeSummary: 'Revised ' + changedSceneIds.length + ' scene(s). Review before applying.' } : {}),
            plannerConfig: { provider: snapshot.mode === 'fixture' ? 'fixture' : 'openrouter', model: snapshot.model, promptVersion, registryVersion }
          });
          outcome = { state: 'succeeded', result: { kind: 'storyboard', storyboardId: id, requiresApply: true }, usage };
        } catch (error) {
          const detail = error instanceof StoryboardValidationError ? error.message
            : 'Local candidate construction or record validation failed.';
          throw new StoryboardProviderError('PROVIDER_RESPONSE_INVALID', `${detail} No candidate was saved.`, usage);
        }
      } catch (error) {
        const safe = error instanceof StoryboardProviderError ? error : new StoryboardProviderError(
          'PROVIDER_OUTCOME_UNKNOWN', 'The provider outcome could not be confirmed. Review usage before requesting another run.');
        paidObservation ??= safe.paidObservation;
        outcome = { state: safe.code === 'PROVIDER_RESPONSE_INVALID' ? 'needs_input' : safe.code === 'ACCESS_DISABLED' ? 'cancelled' : 'failed',
          error: planningError(jobId, safe.code, safe.message), usage: safe.usage };
      }
      await inTransaction(client, async session => {
        if (provider?.paidQuote && outcome.state === 'failed' && outcome.error.code === 'PAID_ESTIMATE_EXCEEDED')
          await closePaidStoryboardBudget(db, session);
        if (provider?.paidQuote && paidObservation) await observePaidStoryboard(db, session, jobId, attemptId, paidObservation);
        const current = await findJob(jobId, session);
        if (!current || (await checkExpiry(current, session)).state !== 'running') return;
        const parent = await projects.find(current.projectId, session);
        if (parent?.activeJobId !== jobId || !await isAdmitted(db, ownerId)) {
          await finish(current, session, { state: 'cancelled', error: planningError(jobId, 'ACCESS_DISABLED', 'The project or account is unavailable.') });
          return;
        }
        if (candidate) await candidates.insertOne(candidate, { session });
        if (snapshot.revision) await messages.append(job.projectId, parent.conversationId, 'assistant',
          candidate?.changeSummary ?? (outcome.state === 'succeeded' ? 'Revision saved.' : outcome.error.message),
          jobId, session, new Date(), snapshot.revision.source.id);
        await finish(current, session, outcome);
      });
    },

    async job(jobId: string) {
      return inTransaction(client, async session => {
        const job = await findJob(jobId, session);
        if (!job) return null;
        await live(job.projectId, session);
        await reserveIdeaRate(db, session, secret, ownerId, 'job-poll', 60);
        return jobView(await checkExpiry(job, session));
      });
    },

    async status(projectId: string) {
      return inTransaction(client, async session => {
        const parent = await live(projectId, session);
        const ready = await storyboardsReady(db, session);
        const row = ready ? await jobs.findOne({ ...scope(projectId), type: { $in: ['storyboard', 'revision'] } }, {
          session, sort: { createdAt: -1, _id: -1 }
        }) : null;
        const job = row && await checkExpiry(validateRecord(jobSchema, row), session);
        const draft = await readProjectDraft(connection, ownerId, projectId, session);
        if (!draft) throw projectNotFound();
        let unavailable = ready ? null : 'Ask the operator to complete storyboard database setup.';
        let pilot = false;
        let paidQuote: { model: string; estimateMicros: number; requestHash: string } | null = null;
        if (ready) {
          try {
            const provider = approvedProvider(projectId);
            pilot = Boolean(provider.pilot);
            if (provider?.paidQuote && !await paidStoryboardSettlementReady(db, session))
              unavailable = 'Ask the operator to complete paid storyboard settlement setup.';
            else if (provider?.paidQuote && publicPilotBrief(draft.config)) {
              const { estimateMicros, requestHash } = provider.paidQuote(draft.config);
              paidQuote = { model: provider.model, estimateMicros, requestHash };
            } else if (provider?.paidQuote) unavailable = 'Save the public 30-second evaluation brief to review the paid estimate.';
            if (provider.pilot && await commands.find(livePermitScope, provider.pilot.permit, session))
              unavailable = 'The single approved evaluation request has been used.';
          } catch { unavailable = 'Storyboard generation is awaiting owner approval.'; }
        }
        const reviewEnabled = ready && await reviewsReady(db, session);
        const revisionLog = reviewEnabled ? await db.collection('messages').find({
          ...scope(projectId), conversationId: parent.conversationId, sourceStoryboardId: { $exists: true }
        }, { session, projection: { _id: 1, role: 1, text: 1, sourceStoryboardId: 1 } })
          .sort({ sequence: -1 }).limit(8).toArray() : [];
        const reviewed = reviewEnabled && await approvals.findOne({
          ...scope(projectId), reviewedDraftRevision: draft.revision, reviewedDraftHash: draft.contentHash
        }, { session });
        return { reviewEnabled, revisionLog: revisionLog.reverse().map(row => ({
          id: opaqueId.parse(row._id), source: opaqueId.parse(row.sourceStoryboardId), ...contextMessage.parse({ role: row.role, text: row.text })
        })), approval: reviewed ? reviewView(validateRecord(approvalSchema, reviewed)) : null,
          draft: draftView(draft), revision: draft.revision, stale: draft.stale, currentStoryboardId: parent.currentStoryboardId ?? null,
          busy: Boolean(parent.activeJobId && parent.activeJobId !== job?._id), job: job ? jobView(job) : null,
          unavailable, pilot, paidQuote, hasBrief: Boolean(draft.config.topic.trim() || draft.config.script.trim()) };
      });
    },

    async list(projectId: string, limit: number, cursor?: string) {
      return inTransaction(client, async session => {
        await live(projectId, session);
        const position = cursor ? decodeCursor(cursor, projectId) : {};
        const rows = await candidates.find({ ...scope(projectId), ...position }, { session })
          .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).toArray();
        const page = rows.slice(0, limit), hasMore = rows.length > limit;
        const last = page.at(-1);
        const payload = hasMore && last ? Buffer.from(JSON.stringify({
          ...scope(projectId), at: last.createdAt.toISOString(), id: last._id, expires: Date.now() + 86400000
        })).toString('base64url') : null;
        return { data: page.map(row => summary(validateRecord(recordSchema, row))),
          page: { hasMore, nextCursor: payload ? payload + '.' + sign(payload) : null } };
      });
    },

    async read(id: string) {
      return inTransaction(client, async session => {
        const row = await candidates.findOne({ ownerId, _id: id }, { session });
        if (!row) throw projectNotFound();
        await live(row.projectId, session);
        const record = validateRecord(recordSchema, row);
        return { ...summary(record), content: record.content };
      });
    },

    async approve(projectId: string, input: z.infer<typeof approvalRequest>, idempotencyKey: string) {
      return inTransaction(client, async session => {
        const parent = await live(projectId, session);
        await requireReviews(session);
        const action = `POST /api/projects/${projectId}/storyboard-approvals`, requestHash = key(input);
        const previous = await replay(projectId, action, idempotencyKey, requestHash, session);
        if (previous) return { data: approvalView.parse(previous), replayed: true };
        const draft = await draftAt(projectId, input.expectedDraftRevision, session);
        if (draft.contentHash !== input.expectedContentHash)
          throw new HttpFailure(409, 'CONTENT_HASH_CHANGED', 'Review the saved draft again.');
        if (parent.activeJobId) throw new HttpFailure(409, 'PROJECT_BUSY', 'Wait for the current job to finish.');
        const parsed = engineContentSchema.safeParse(draft.editablePlan);
        if (!input.approve || !draft.sourceStoryboardId || !parsed.success || draft.stale || !draft.validation.valid ||
            key(toEngineInput(draft.config)) !== key(parsed.data.input) || pacingIssues(parsed.data).length)
          throw new HttpFailure(422, 'VALIDATION_FAILED', 'Resolve all storyboard issues before approval.');
        const content = parsed.data, hashes = storyboardHashes(content);
        const source = await sourceVersion(projectId, draft.sourceStoryboardId, session);
        const at = new Date();
        const fence = await parents.updateOne({ ownerId, _id: projectId, deletedAt: null,
          draftRevision: draft.revision, activeJobId: { $exists: false } }, { $inc: { contentRevision: Long.ONE } }, { session });
        if (!fence.matchedCount) throw new HttpFailure(409, 'REVISION_CONFLICT', 'Review the saved draft again.');
        let approval = await approvals.findOne({ ...scope(projectId), reviewedDraftRevision: draft.revision }, { session });
        if (!approval) {
          const approvalId = newPlanningId('approval');
          const exact = source.contentHash === hashes.contentHash && source.state === 'review_ready';
          const subjectId = exact ? source._id : newPlanningId('stb');
          const prior = await approvals.findOne({ ...scope(projectId), subjectHash: hashes.storyHash,
            reviewedContentHash: { $ne: hashes.contentHash } }, { session, sort: { reviewedDraftRevision: -1 } });
          approval = validateRecord(approvalSchema, {
            ...common(projectId, at), _id: approvalId, kind: 'story', subjectId, subjectHash: hashes.storyHash,
            reviewedContentHash: hashes.contentHash, reviewedDraftRevision: draft.revision, reviewedDraftHash: draft.contentHash,
            approvedBy: ownerId, approvedAt: at, reason: prior ? 'visual_inheritance' : 'explicit',
            ...(prior ? { inheritedFromApprovalId: validateRecord(approvalSchema, prior)._id } : {})
          });
          if (exact) {
            await candidates.updateOne({ ...scope(projectId), _id: source._id, state: 'review_ready' },
              { $set: { state: 'approved', approvalId, updatedAt: at } }, { session });
          } else {
            const snapshot = validateRecord(recordSchema, {
              ...common(projectId, at), _id: subjectId, parentId: source._id, sourceDraftRevision: draft.revision,
              content, ...hashes, canonicalizationVersion: 1, state: 'approved', approvalId,
              estimatedDurationSeconds: estimatedSeconds(content), warnings: source.warnings,
              changedSceneIds: changedScenes(source.content, content), changeSummary: 'Approved working draft',
              plannerConfig: source.plannerConfig
            });
            await candidates.insertOne(snapshot, { session });
          }
          await approvals.insertOne(approval, { session });
        }
        const data = reviewView(validateRecord(approvalSchema, approval));
        if (data.reviewedDraftHash !== draft.contentHash) throw new HttpFailure(409, 'CONTENT_HASH_CHANGED', 'Review the saved draft again.');
        await commands.insert({ ...common(projectId, at), _id: newPlanningId('cmd'), scope: action, idempotencyKey,
          requestHash, state: 'accepted', responseStatus: 200, responseBody: data, resourceIds: [data.storyboardId, data.id] }, session);
        return { data, replayed: false };
      });
    },

    async apply(projectId: string, input: z.infer<typeof applyRequest>, idempotencyKey: string) {
      return inTransaction(client, async session => {
        const parent = await live(projectId, session);
        await requireSetup(session);
        const action = `POST /api/projects/${projectId}/draft/apply`, requestHash = key(input);
        const previous = await replay(projectId, action, idempotencyKey, requestHash, session);
        const record = await sourceVersion(projectId, input.storyboardId, session);
        if (record.contentHash !== input.expectedContentHash)
          throw new HttpFailure(409, 'CONTENT_HASH_CHANGED', 'Reload the saved storyboard before applying it.');
        if (previous) {
          const saved = await applications.findOne({ ...scope(projectId), _id: opaqueId.parse(previous.applicationId), storyboardId: record._id }, { session });
          const applied = validateRecord(applicationSchema, saved);
          if (applied.contentHash !== key({ config: applied.config, editablePlan: record.content })) throw Error('Apply checkpoint hash differs.');
          return { data: { projectId, revision: applied.revision, config: applied.config, editablePlan: record.content,
            sourceStoryboardId: record._id, contentHash: applied.contentHash, stale: applied.stale, validation: applied.validation,
            updatedAt: applied.draftUpdatedAt.toISOString() }, replayed: true };
        }
        const draft = await draftAt(projectId, input.expectedDraftRevision, session);
        const appliedHash = key({ config: draft.config, editablePlan: record.content });
        let next = draft;
        if (draft.sourceStoryboardId !== record._id || draft.contentHash !== appliedHash || parent.currentStoryboardId !== record._id) {
          if (draft.revision === 2147483647) throw new HttpFailure(409, 'REVISION_CONFLICT', 'The draft revision limit was reached.');
          let stale = true;
          try { stale = key(toEngineInput(draft.config)) !== key(record.content.input); }
          catch { /* A restored version can use an earlier planning brief. */ }
          next = { ...draft, contentHash: appliedHash, editablePlan: record.content, sourceStoryboardId: record._id,
            revision: draft.revision + 1, updatedAt: new Date(), stale, validation: {
              valid: !stale, issues: stale ? [{ path: 'editablePlan', code: 'STALE_PLAN', message: 'This storyboard uses earlier Idea settings.' }] : []
            } };
          if (!await replaceProjectDraft(connection, ownerId, projectId, draft.revision, next, session))
            throw new HttpFailure(409, 'REVISION_CONFLICT', 'Reload the saved draft before applying.');
          await parents.updateOne({ _id: projectId, ownerId, deletedAt: null, draftRevision: next.revision },
            { $set: { currentStoryboardId: record._id } }, { session });
        }
        const data = draftView(next);
        // Keep the receipt bounded while preserving the exact response on replay.
        const at = new Date(), applicationId = newPlanningId('apply');
        await applications.insertOne(validateRecord(applicationSchema, {
          ...common(projectId, at), _id: applicationId, storyboardId: record._id, revision: next.revision, config: next.config,
          contentHash: next.contentHash, stale: next.stale, validation: next.validation, draftUpdatedAt: next.updatedAt
        }), { session });
        await commands.insert({ ...common(projectId, at), _id: newPlanningId('cmd'), scope: action, idempotencyKey,
          requestHash, state: 'accepted', responseStatus: 200, responseBody: { applicationId }, resourceIds: [record._id, applicationId] }, session);
        return { data, replayed: false };
      });
    }
  };
}
