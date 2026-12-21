import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ClientSession, Db } from 'mongodb';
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

const laterDependencies = ['messages', 'storyboards', 'approvals', 'videos', 'assets', 'mediaGrants', 'publishIntents'];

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
    // Later milestones own these records and their external effects. Retain all
    // content and the durable job if this local worker cannot prove it is safe.
    if (tombstone.activeJobId || tombstone.currentStoryboardId || tombstone.latestReadyVideoId ||
        tombstone.selectedVideoId || await jobs.findOne({ ...scope, type: { $ne: 'cleanup' } }, { session })) return;
    for (const name of laterDependencies) {
      if (await db.collection(name).findOne(scope, { session, projection: { _id: 1 } })) return;
    }
    await db.collection('drafts').deleteOne(scope, { session });
    await db.collection('conversations').deleteOne({ ...scope, kind: 'project' }, { session });
    // Keep the key and target as a tombstone for create-command authorization
    // while removing its private response. It can only return 404 from here.
    await db.collection<CommandRecord>('commands').updateMany({ ...scope, scope: projectCreateScope }, {
      $set: { responseBody: {}, updatedAt }
    }, { session });
    await projects.updateOne(target, { $set: { title: 'Deleted project', flags: emptyProjectFlags } }, { session });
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
