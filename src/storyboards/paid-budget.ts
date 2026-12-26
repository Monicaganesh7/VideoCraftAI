import 'server-only';
import { MongoServerError, type ClientSession, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import { paidStoryboardSettlementReady } from '../projects/setup.ts';
import { paidModelIds, paidSpendLimitMicros, type PaidModel } from './paid.ts';
import { paidKeyHash, paidObservationSchema, verifyPaidCharge, type PaidObservation } from './paid-evidence.ts';

const action = 'storyboard-paid-evaluation-v1';
const subjectHash = key('global storyboard paid evaluation');
const id = 'lim_' + key({ action, subjectHash });
const lockId = 'lim_' + key({ action: 'storyboard-paid-lock-v1', subjectHash });
const windowStart = new Date('2026-01-01T00:00:00Z');
const expiresAt = new Date('2100-01-01T00:00:00Z');
export const livePermitScope = 'F09 OpenRouter live approval';

type Hold = { _id: string; schemaVersion: 1; model: PaidModel; requestHash: string; estimateMicros: number;
  source: 'dispatch' | 'legacy'; createdAt: Date; updatedAt: Date; attemptId?: string; startedAt?: Date; finishedAt?: Date;
  observed?: PaidObservation; actualMicros?: number; settledAt?: Date };
type Quote = Pick<Hold, 'requestHash' | 'estimateMicros'>;
const holds = (db: Db) => db.collection<Hold>('storyboardPaidHolds');
const buckets = (db: Db) => db.collection<{ _id: string; count: number; updatedAt: Date }>('rateLimitBuckets');
const conflict = () => new HttpFailure(409, 'PAID_SETTLEMENT_CONFLICT', 'Paid storyboard settlement evidence is missing or inconsistent.');
const locked = () => new HttpFailure(409, 'PAID_BUDGET_EXHAUSTED', 'The paid evaluation budget is closed.');

// A shared, non-renewing evaluation reserve. Counts are integer USD microdollars.
export async function reservePaidStoryboard(db: Db, session: ClientSession, estimateMicros: number) {
  const at = new Date(), collection = buckets(db);
  if (!Number.isSafeInteger(estimateMicros) || estimateMicros <= 0 || at >= expiresAt)
    throw locked();
  if (await collection.findOne({ _id: lockId }, { session })) throw locked();
  const saved = await collection.findOne({ _id: id }, { session });
  if ((saved?.count ?? 0) + estimateMicros > paidSpendLimitMicros)
    throw new HttpFailure(409, 'PAID_BUDGET_EXHAUSTED', 'The remaining paid evaluation budget is insufficient.');
  await collection.updateOne({ _id: id }, {
    $setOnInsert: { schemaVersion: 1, createdAt: at, action, subjectHash, windowStart, expiresAt },
    $set: { updatedAt: at }, $inc: { count: estimateMicros }
  }, { upsert: true, session });
}

export async function closePaidStoryboardBudget(db: Db, session: ClientSession) {
  const at = new Date(), collection = buckets(db);
  await collection.updateOne({ _id: lockId }, { $setOnInsert: { schemaVersion: 1, createdAt: at, updatedAt: at,
    action: 'storyboard-paid-lock-v1', count: 1, subjectHash, windowStart, expiresAt } }, { upsert: true, session });
  // Touch the same document as reservations and settlements to serialize the lock with both.
  const ledger = await collection.findOne({ _id: id }, { session });
  if (!ledger) throw conflict();
  await collection.updateOne({ _id: id }, { $set: { updatedAt: new Date(Math.max(at.getTime(), ledger.updatedAt.getTime() + 1)) } }, { session });
}

export async function holdPaidStoryboard(db: Db, session: ClientSession, jobId: string, model: string, quote: Quote) {
  if (!await paidStoryboardSettlementReady(db, session))
    throw new HttpFailure(503, 'PAID_SETTLEMENT_SETUP_REQUIRED', 'Apply the paid storyboard settlement migration first.');
  const paidModel = z.enum(paidModelIds).parse(model);
  await reservePaidStoryboard(db, session, quote.estimateMicros);
  const at = new Date();
  await holds(db).insertOne({ _id: jobId, schemaVersion: 1, source: 'dispatch', model: paidModel,
    requestHash: quote.requestHash, estimateMicros: quote.estimateMicros, createdAt: at, updatedAt: at }, { session });
}

export async function bindPaidStoryboardAttempt(db: Db, session: ClientSession, jobId: string, attemptId: string, startedAt: Date) {
  const written = await holds(db).updateOne({ _id: jobId, source: 'dispatch', attemptId: { $exists: false } },
    { $set: { attemptId, startedAt, updatedAt: startedAt } }, { session });
  if (written.matchedCount !== 1) throw conflict();
}

export async function paidHoldMatches(db: Db, session: ClientSession, jobId: string, model: string, quote: Quote) {
  return Boolean(await holds(db).findOne({ _id: jobId, source: 'dispatch', model: model as PaidModel,
    requestHash: quote.requestHash, estimateMicros: quote.estimateMicros, attemptId: { $exists: false } }, { session }));
}

export async function observePaidStoryboard(db: Db, session: ClientSession, jobId: string, attemptId: string, observed: PaidObservation) {
  const at = new Date();
  const written = await holds(db).updateOne({ _id: jobId, attemptId, observed: { $exists: false },
    estimateMicros: { $gte: observed.costMicros } }, { $set: { observed, finishedAt: at, updatedAt: at } }, { session });
  if (written.matchedCount !== 1) throw conflict();
}

async function applySettlement(db: Db, session: ClientSession, verified: Hold, actualMicros: number) {
  const collection = holds(db);
  const current = await collection.findOne({ _id: verified._id }, { session });
  if (!current || !current.attemptId || !current.observed || current.attemptId !== verified.attemptId ||
      key(current.observed) !== key(verified.observed) || current.estimateMicros !== verified.estimateMicros ||
      current.model !== verified.model || current.requestHash !== verified.requestHash ||
      current.observed.costMicros !== actualMicros || actualMicros > current.estimateMicros) throw conflict();
  if (current.actualMicros !== undefined) {
    if (current.actualMicros !== actualMicros) throw conflict();
    return { actualMicros, releasedMicros: 0, replayed: true };
  }
  const ledger = buckets(db), at = new Date(), releasedMicros = current.estimateMicros - actualMicros;
  if (await ledger.findOne({ _id: lockId }, { session })) throw locked();
  const updated = await ledger.updateOne({ _id: id, count: { $gte: current.estimateMicros, $lte: paidSpendLimitMicros } },
    { $inc: { count: -releasedMicros }, $set: { updatedAt: at } }, { session });
  if (updated.matchedCount !== 1) throw conflict();
  const settled = await collection.updateOne({ _id: current._id, settledAt: { $exists: false } },
    { $set: { settledAt: at, updatedAt: at, actualMicros } }, { session });
  if (settled.matchedCount !== 1) throw conflict();
  return { actualMicros, releasedMicros, replayed: false };
}

export async function settlePaidStoryboard(connection: DatabaseConnection, jobId: string, apiKey: string, fetcher = fetch) {
  const { db, client } = connection;
  const hold = await holds(db).findOne({ _id: jobId });
  if (!hold?.observed || !hold.startedAt || !hold.finishedAt) throw conflict();
  if (!apiKey || hold.observed.keyHash !== paidKeyHash(apiKey)) throw conflict();
  if (hold.actualMicros !== undefined && hold.settledAt)
    return { actualMicros: hold.actualMicros, releasedMicros: 0, replayed: true };
  const cost = await verifyPaidCharge(hold.observed, hold.model, hold.startedAt, hold.finishedAt, apiKey, fetcher);
  if (cost === null) throw conflict();
  return inTransaction(client, session => applySettlement(db, session, hold, cost));
}

const legacyEntry = paidObservationSchema.omit({ keyHash: true }).extend({
  jobId: z.string().regex(/^job_[a-z0-9-]+$/), estimateMicros: z.number().int().positive().max(paidSpendLimitMicros)
});
export type LegacyPaidEntry = z.infer<typeof legacyEntry>;

// An operator supplies the complete historical batch from the original one-shot response captures.
// Every provider lookup and database match must succeed before the transaction releases any funds.
export async function reconcileLegacyPaidStoryboards(connection: DatabaseConnection, evidence: LegacyPaidEntry[], apiKey: string, fetcher = fetch) {
  const entries = z.array(legacyEntry).min(1).max(20).parse(evidence);
  if (new Set(entries.map(entry => entry.jobId)).size !== entries.length ||
      new Set(entries.map(entry => entry.generationId)).size !== entries.length) throw conflict();
  const { db, client } = connection;
  if (!await paidStoryboardSettlementReady(db)) throw conflict();
  const at = new Date();
  const verified = await Promise.all(entries.map(async ({ jobId, estimateMicros, ...observation }): Promise<Hold> => {
    const job = await db.collection<Document & { _id: string }>('jobs').findOne({ _id: jobId, type: 'storyboard', state: 'needs_input',
      executionAttempt: 1, 'inputSnapshot.mode': 'live', 'error.code': 'PROVIDER_RESPONSE_INVALID' });
    const model = z.enum(paidModelIds).safeParse(job?.inputSnapshot?.model).data;
    if (!job || !model || !(job.finishedAt instanceof Date) || key(job.inputSnapshot) !== job.inputHash) throw conflict();
    const scope = { ownerId: job.ownerId, projectId: job.projectId };
    const [attempts, stages, outbox, permits] = await Promise.all([
      db.collection('stageAttempts').find({ ...scope, jobId }).limit(2).toArray(),
      db.collection('jobStages').find({ ...scope, jobId }).limit(2).toArray(),
      db.collection('outbox').find({ ...scope, aggregateId: jobId, eventType: 'storyboard.requested' }).limit(2).toArray(),
      db.collection('commands').find({ ...scope, scope: livePermitScope, resourceIds: jobId }).limit(2).toArray()
    ]);
    const [attempt] = attempts, [stage] = stages, [event] = outbox, [permit] = permits;
    const requestHash = z.string().regex(/^[a-f0-9]{64}$/).safeParse(permit?.responseBody?.paidRequestHash).data;
    if (attempts.length !== 1 || attempt.state !== 'failed' || attempt.attemptNumber !== 1 || attempt.fingerprint !== job.inputHash ||
        !(attempt.startedAt instanceof Date) || !(attempt.finishedAt instanceof Date) ||
        attempt.startedAt < job.createdAt || attempt.finishedAt < attempt.startedAt || attempt.finishedAt > job.finishedAt ||
        stages.length !== 1 || stage.stageKey !== 'plan' || stage.state !== 'failed' ||
        stage._id !== attempt.stageId || stage.currentAttemptId !== attempt._id || stage.fingerprint !== job.inputHash ||
        attempt.usage?.inputTokens !== observation.inputTokens || attempt.usage?.outputTokens !== observation.outputTokens ||
        attempt.usage?.totalTokens !== observation.inputTokens + observation.outputTokens ||
        outbox.length !== 1 || event.state !== 'sent' || event.attempts !== 1 || permits.length !== 1 ||
        key(permit.idempotencyKey) !== job.inputSnapshot.permitHash || !requestHash ||
        permit.responseBody.estimateMicros !== estimateMicros || observation.costMicros > estimateMicros) throw conflict();
    const observed = { ...observation, keyHash: paidKeyHash(apiKey) };
    const cost = await verifyPaidCharge(observed, model, attempt.startedAt, attempt.finishedAt, apiKey, fetcher);
    if (cost === null) throw conflict();
    return { _id: jobId, schemaVersion: 1, model, requestHash, estimateMicros, source: 'legacy',
      createdAt: job.createdAt, updatedAt: at, attemptId: String(attempt._id), startedAt: attempt.startedAt,
      finishedAt: attempt.finishedAt, observed };
  }));
  try {
    return await inTransaction(client, async session => {
      const previous = await holds(db).find({ source: 'legacy' }, { session }).toArray();
      if (previous.length === 0) {
        // Older binaries represented a spend lock as a full counter. A full legacy
        // ledger is deliberately ineligible for automatic historical backfill.
        const ledger = await buckets(db).findOne({ _id: id }, { session });
        const total = verified.reduce((sum, hold) => sum + hold.estimateMicros, 0);
        if (!ledger || ledger.count !== total || total >= paidSpendLimitMicros || await holds(db).findOne({}, { session })) throw conflict();
        await holds(db).insertMany(verified, { session });
      } else if (previous.length !== verified.length || previous.some(hold => !verified.some(entry => entry._id === hold._id))) throw conflict();
      const results = [];
      for (const hold of verified) results.push(await applySettlement(db, session, hold, hold.observed!.costMicros));
      return results;
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw conflict();
    throw error;
  }
}

export async function paidStoryboardBudget(db: Db) {
  const ledger = await buckets(db).findOne({ _id: id });
  const closed = Boolean(await buckets(db).findOne({ _id: lockId }));
  const committedMicros = ledger?.count ?? 0;
  return { committedMicros, availableMicros: closed ? 0 : paidSpendLimitMicros - committedMicros, closed };
}
