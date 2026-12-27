import 'server-only';
import { randomUUID } from 'node:crypto';
import { Long, type ClientSession, type Db, type Document } from 'mongodb';
import type { z } from 'zod';
import type { operationError } from '../ideas/model.ts';
import type { ProjectRecord } from '../db/records.ts';

type JobIdentity = { _id: string; ownerId: string; projectId: string; inputHash: string; deadlineAt: Date };
type SafeError = z.infer<typeof operationError>;
export const newPlanningId = (prefix: string) => prefix + '_' + randomUUID();
export const planningError = (jobId: string, code: string, message: string): SafeError =>
  ({ code, message, retryable: false, correlationId: jobId });

export async function recordPlanningStart(db: Db, job: JobIdentity, session: ClientSession, at: Date) {
  const { _id: jobId, ownerId, projectId, inputHash, deadlineAt } = job;
  const scope = { ownerId, projectId }, stageId = newPlanningId('stage'), attemptId = newPlanningId('attempt');
  const base = { schemaVersion: 1, ...scope, jobId, state: 'request_started', fingerprint: inputHash,
    fence: Long.ONE, artifactIds: [], createdAt: at, updatedAt: at };
  await db.collection<Document & { _id: string }>('jobStages').insertOne({ ...base, _id: stageId, stageKey: 'plan',
    currentAttemptId: attemptId, lease: { holder: attemptId, until: deadlineAt, fence: Long.ONE } }, { session });
  await db.collection<Document & { _id: string }>('stageAttempts').insertOne({ ...base, _id: attemptId, stageId,
    attemptNumber: 1, outputKeys: [], startedAt: at }, { session });
  await db.collection('outbox').updateOne({ ...scope, aggregateId: jobId, state: 'pending' },
    { $set: { state: 'sent', sentAt: at, updatedAt: at }, $inc: { attempts: 1 } }, { session });
  return attemptId;
}

export async function recordPlanningFinish(db: Db, job: JobIdentity, session: ClientSession, at: Date,
  outcome: { usage?: object } & ({ state: 'succeeded' } | { state: 'failed' | 'needs_input' | 'cancelled'; error: SafeError })) {
  const { _id: jobId, ownerId, projectId } = job;
  const scope = { ownerId, projectId }, success = outcome.state === 'succeeded';
  await db.collection<ProjectRecord>('projects').updateOne({ _id: projectId, ownerId, activeJobId: jobId }, {
    $unset: { activeJobId: '' }, $set: { 'flags.generating': false }, $inc: { contentRevision: Long.ONE }, $max: { updatedAt: at }
  }, { session });
  const state = success ? 'succeeded' : outcome.error.code === 'PROVIDER_OUTCOME_UNKNOWN' ? 'outcome_unknown'
    : outcome.state === 'cancelled' ? 'cancelled' : 'failed';
  const stageUpdate = { state, updatedAt: at, ...(!success ? { error: outcome.error } : {}) };
  await db.collection('jobStages').updateOne({ ...scope, jobId, stageKey: 'plan', state: 'request_started' },
    { $set: stageUpdate, $unset: { lease: '' } }, { session });
  await db.collection('stageAttempts').updateOne({ ...scope, jobId, state: 'request_started' },
    { $set: { ...stageUpdate, finishedAt: at, ...(outcome.usage ? { usage: outcome.usage } : {}) } }, { session });
  await db.collection('outbox').updateOne({ ...scope, aggregateId: jobId, state: 'pending' },
    { $set: { state: 'sent', sentAt: at, updatedAt: at } }, { session });
}

export async function expirePlanningSlot(db: Db, ownerId: string, projectId: string, jobId: string, session: ClientSession) {
  const jobs = db.collection<JobIdentity & { type: string; state: string }>('jobs');
  const job = await jobs.findOne({ _id: jobId, ownerId, projectId, type: { $in: ['brainstorm', 'storyboard', 'revision'] },
    state: { $in: ['queued', 'running'] } }, { session });
  const at = new Date();
  if (!job || job.deadlineAt > at) return false;
  const error = job.state === 'running'
    ? planningError(jobId, 'PROVIDER_OUTCOME_UNKNOWN', 'The provider response could not be confirmed. Review usage before trying again.')
    : planningError(jobId, 'JOB_EXPIRED', 'The queued request expired before dispatch.');
  await jobs.updateOne({ _id: jobId, ownerId, projectId, state: job.state }, {
    $set: { state: 'failed', stage: 'finalize', error, updatedAt: at, finishedAt: at }, $inc: { revision: 1 }, $unset: { activeSlot: '' }
  }, { session });
  await recordPlanningFinish(db, job, session, at, { state: 'failed', error });
  return true;
}
