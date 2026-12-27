import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Long, type ClientSession, type Db } from 'mongodb';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { DatabaseError } from '../db/config.ts';
import { base, int, opaqueId, validateRecord, type CommandRecord, type ProjectRecord } from '../db/records.ts';
import { digest } from '../contracts/common.ts';
import { key } from '../pipeline/hash.ts';
import { projectCreateScope } from './contracts.ts';

const result = z.object({ kind: z.literal('cleanup'), externalOutcomePending: z.literal(false) }).strict();
const jobSchema = base.extend({
  ownerId: opaqueId, projectId: opaqueId, type: z.literal('cleanup'), state: z.enum(['queued', 'succeeded']),
  revision: int.min(1), stage: z.enum(['queued', 'cleanup']), executionAttempt: int.min(1),
  inputSnapshot: z.object({ projectId: opaqueId }).strict(), inputHash: digest, deadlineAt: z.date(),
  progress: z.object({}).strict(), result: result.optional(), finishedAt: z.date().optional()
}).superRefine((job, ctx) => {
  const finished = job.state === 'succeeded';
  if (job.inputSnapshot.projectId !== job.projectId || key(job.inputSnapshot) !== job.inputHash ||
      finished !== Boolean(job.finishedAt) || finished !== Boolean(job.result) || finished !== (job.stage === 'cleanup'))
    ctx.addIssue({ code: 'custom', message: 'Inconsistent cleanup job.' });
});
type CleanupJob = z.infer<typeof jobSchema>;
type CleanupEvent = {
  _id: string; schemaVersion: 1; createdAt: Date; updatedAt: Date; ownerId: string; projectId: string;
  eventId: string; aggregateId: string; eventType: 'project.cleanup'; payloadIds: { jobId: string; projectId: string };
  state: 'pending' | 'sent'; attempts: number; availableAt: Date; sentAt?: Date;
};

export const emptyProjectFlags = {
  drafts: false, generating: false, ready: false, scheduled: false, published: false, needsAttention: false
};

export function prepareCleanup(ownerId: string, projectId: string, at: Date) {
  const jobId = 'job_' + randomUUID();
  const eventId = 'evt_' + randomUUID();
  const common = { schemaVersion: 1 as const, ownerId, projectId, createdAt: at, updatedAt: at };
  const inputSnapshot = { projectId };
  const job: CleanupJob = {
    ...common, _id: jobId, type: 'cleanup', state: 'queued', stage: 'queued', revision: 1, executionAttempt: 1,
    inputSnapshot, inputHash: key(inputSnapshot), deadlineAt: new Date(at.getTime() + 86_400_000), progress: {}
  };
  const event: CleanupEvent = {
    ...common, _id: eventId, eventId, aggregateId: jobId, eventType: 'project.cleanup',
    payloadIds: { jobId, projectId }, state: 'pending', attempts: 0, availableAt: at
  };
  return { job, event };
}

export async function insertCleanup(db: Db, records: ReturnType<typeof prepareCleanup>, session: ClientSession) {
  await db.collection<CleanupJob>('jobs').insertOne(validateRecord(jobSchema, records.job), { session });
  await db.collection<CleanupEvent>('outbox').insertOne(records.event, { session });
}

export async function getCleanupJob(db: Db, ownerId: string, jobId: string) {
  const row = await db.collection<CleanupJob>('jobs').findOne({ _id: jobId, ownerId, type: 'cleanup' });
  if (!row) return null;
  const job = validateRecord(jobSchema, row);
  return {
    id: job._id, projectId: job.projectId, type: job.type, state: job.state, stage: job.stage,
    revision: job.revision, attempt: job.executionAttempt,
    progress: { completedScenes: null, totalScenes: null, renderPercent: null },
    result: job.result ?? null, error: null, inputRequest: null, actions: { cancel: false, retry: false },
    createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null
  };
}

const laterDependencies = ['approvals', 'videos', 'assets', 'mediaGrants', 'publishIntents'];

export async function finishLocalCleanup(connection: DatabaseConnection, ownerId: string, projectId: string, jobId: string) {
  const { db, client } = connection;
  const updatedAt = new Date();
  const scope = { ownerId, projectId };
  await inTransaction(client, async session => {
    const jobs = db.collection<CleanupJob>('jobs');
    const pending = await jobs.findOne({ ...scope, _id: jobId, type: 'cleanup', state: 'queued' }, { session });
    if (!pending) return;
    validateRecord(jobSchema, pending);
    const projects = db.collection<ProjectRecord>('projects');
    const target = { _id: projectId, ownerId, deletedAt: { $type: 'date' as const } };
    const tombstone = await projects.findOne(target, { session });
    if (!tombstone) throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Cleanup requires a tombstoned project.');
    // Retain the evidence of any planning request already sent to a provider.
    const planningJobs = db.collection<{ _id: string; ownerId: string; projectId: string; type: string; state: string }>('jobs');
    if (tombstone.activeJobId) {
      const active = await planningJobs.findOne({ ...scope, _id: tombstone.activeJobId, type: { $in: ['brainstorm', 'storyboard', 'revision'] }, state: { $in: ['queued', 'running'] } }, { session });
      if (!active) return;
      const error = { code: active.state === 'running' ? 'PROVIDER_OUTCOME_UNKNOWN' : 'PROJECT_DELETED',
        message: active.state === 'running' ? 'The project was deleted while the request was running.' : 'The project was deleted before dispatch.', retryable: false, correlationId: active._id };
      await planningJobs.updateOne({ ...scope, _id: active._id, state: active.state }, { $set: { state: 'cancelled', stage: 'finalize', error, finishedAt: updatedAt, updatedAt },
        $unset: { activeSlot: '' }, $inc: { revision: 1 } }, { session });
      await projects.updateOne(target, { $unset: { activeJobId: '' }, $set: { 'flags.generating': false }, $inc: { contentRevision: Long.ONE } }, { session });
      await db.collection('jobStages').updateOne({ ...scope, jobId: active._id, state: 'request_started' }, { $set: { state: 'outcome_unknown', error, updatedAt }, $unset: { lease: '' } }, { session });
      await db.collection('stageAttempts').updateOne({ ...scope, jobId: active._id, state: 'request_started' }, { $set: { state: 'outcome_unknown', error, finishedAt: updatedAt, updatedAt } }, { session });
      await db.collection('outbox').updateOne({ ...scope, aggregateId: active._id, state: 'pending' }, { $set: { state: 'sent', sentAt: updatedAt, updatedAt } }, { session });
      if (active.state === 'running') return;
    }
    // Preserve dependencies belonging to later milestones or uncertain requests.
    if (tombstone.latestReadyVideoId || tombstone.selectedVideoId ||
        await planningJobs.findOne({ ...scope, type: { $nin: ['cleanup', 'brainstorm', 'storyboard', 'revision'] } }, { session })) return;
    const completedPlanning = await planningJobs.find({ ...scope, type: { $in: ['brainstorm', 'storyboard', 'revision'] } }, { session }).toArray();
    if (completedPlanning.some(job => !['succeeded', 'failed', 'needs_input', 'cancelled'].includes(job.state)) ||
        await db.collection('stageAttempts').findOne({ ...scope, state: { $in: ['request_started', 'outcome_unknown'] } }, { session })) return;
    const planningIds = completedPlanning.map(job => job._id);
    for (const name of laterDependencies) {
      if (await db.collection(name).findOne(scope, { session, projection: { _id: 1 } })) return;
    }
    const storyboards = db.collection<{ _id: string; ownerId: string; projectId: string; state: string; createdByJobId: string }>('storyboards');
    const storyboardIds = completedPlanning.filter(job => job.type === 'storyboard' || job.type === 'revision').map(job => job._id);
    const disposable = { ...scope, state: 'review_ready', createdByJobId: { $in: storyboardIds } };
    if (tombstone.currentStoryboardId && !await storyboards.findOne({ ...disposable, _id: tombstone.currentStoryboardId }, { session })) return;
    if (await storyboards.findOne({ ...scope, $or: [{ state: { $ne: 'review_ready' } }, { createdByJobId: { $nin: storyboardIds } }] }, { session })) return;
    if (await db.collection('messages').findOne({ ...scope, jobId: { $nin: planningIds } }, { session })) return;
    if (planningIds.length) {
      await db.collection('messages').deleteMany({ ...scope, jobId: { $in: planningIds } }, { session });
      await db.collection('jobStages').deleteMany({ ...scope, jobId: { $in: planningIds } }, { session });
      await db.collection('stageAttempts').deleteMany({ ...scope, jobId: { $in: planningIds } }, { session });
      await db.collection('outbox').deleteMany({ ...scope, eventType: { $in: ['brainstorm.requested', 'storyboard.requested', 'revision.requested'] }, aggregateId: { $in: planningIds } }, { session });
      await planningJobs.deleteMany({ ...scope, type: { $in: ['brainstorm', 'storyboard', 'revision'] }, _id: { $in: planningIds } }, { session });
      await db.collection<CommandRecord>('commands').updateMany({ ...scope, scope: { $in: ['/brainstorm', '/storyboards', '/draft/apply', '/revisions'].map(path =>
        `POST /api/projects/${projectId}${path}`) } }, { $set: { responseBody: {}, updatedAt } }, { session });
    }
    if (storyboardIds.length) {
      await db.collection('storyboardApplications').deleteMany(scope, { session });
      await storyboards.deleteMany(disposable, { session });
    }
    await db.collection('drafts').deleteOne(scope, { session });
    await db.collection('conversations').deleteOne({ ...scope, kind: 'project' }, { session });
    // Keep the key and target as a tombstone for create-command authorization
    // while removing its private response. It can only return 404 from here.
    await db.collection<CommandRecord>('commands').updateMany({ ...scope, scope: projectCreateScope }, {
      $set: { responseBody: {}, updatedAt }
    }, { session });
    await projects.updateOne(target, { $set: { title: 'Deleted project', flags: emptyProjectFlags }, $unset: { currentStoryboardId: '' } }, { session });
    await jobs.updateOne({ ...scope, _id: jobId, state: 'queued' }, {
      $set: { state: 'succeeded', stage: 'cleanup', updatedAt, finishedAt: updatedAt,
        result: { kind: 'cleanup', externalOutcomePending: false } },
      $inc: { revision: 1 }
    }, { session });
    const delivered = await db.collection<CleanupEvent>('outbox').updateOne({
      ...scope, aggregateId: jobId, eventType: 'project.cleanup', state: 'pending'
    }, { $set: { state: 'sent', updatedAt, sentAt: updatedAt }, $inc: { attempts: 1 } }, { session });
    if (!delivered.matchedCount) throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Cleanup event is missing.');
  });
}
