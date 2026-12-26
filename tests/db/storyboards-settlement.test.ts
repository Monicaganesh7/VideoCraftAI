import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Document } from 'mongodb';
import { createDatabaseConnection, inTransaction, type DatabaseConnection } from '../../src/db/client.ts';
import { key } from '../../src/pipeline/hash.ts';
import { paidStoryboardSettlementReady, setupIdeas, setupPaidStoryboardSettlement, setupStoryboards } from '../../src/projects/setup.ts';
import { planningError, recordPlanningFinish, recordPlanningStart } from '../../src/projects/planning-journal.ts';
import { bindPaidStoryboardAttempt, closePaidStoryboardBudget, holdPaidStoryboard, observePaidStoryboard,
  livePermitScope, paidStoryboardBudget, reconcileLegacyPaidStoryboards, reservePaidStoryboard,
  settlePaidStoryboard, type LegacyPaidEntry } from '../../src/storyboards/paid-budget.ts';
import { paidKeyHash, type PaidObservation } from '../../src/storyboards/paid-evidence.ts';
import { paidModelIds } from '../../src/storyboards/paid.ts';
import { brief } from './storyboard-fixture.ts';

let replica: MongoMemoryReplSet;
let pool: ReturnType<typeof createDatabaseConnection>;
let connection: DatabaseConnection;
const apiKey = 'mock-settlement-key';
const terra = paidModelIds[0];

before(async () => {
  replica = await MongoMemoryReplSet.create({ binary: { version: '8.0.12', downloadDir: path.resolve('runs/mongodb-binaries') },
    replSet: { count: 1, ip: '127.0.0.1' } });
  pool = createDatabaseConnection({ uri: replica.getUri(), database: 'storyboard_settlement_test' });
  connection = await pool.get();
  await setupIdeas(connection.db);
  await setupStoryboards(connection.db);
  await setupPaidStoryboardSettlement(connection.db);
});
after(async () => { await pool?.close(); await replica?.stop(); });

test('F09 migration 007 requires 006 and verifies the same schema on repeat', async () => {
  const db = connection.client.db('storyboard_migration_test');
  await setupIdeas(db);
  await assert.rejects(setupPaidStoryboardSettlement(db), { code: 'STORYBOARD_SETUP_REQUIRED' });
  assert.equal(await paidStoryboardSettlementReady(db), false);
  await setupStoryboards(db);
  assert.equal((await setupPaidStoryboardSettlement(db)).state, 'completed');
  assert.equal((await setupPaidStoryboardSettlement(db)).state, 'verified');
  assert.equal(await paidStoryboardSettlementReady(db), true);
});

function charge(generationId: string, costMicros: number): PaidObservation {
  return { generationId, keyHash: paidKeyHash(apiKey), costMicros, inputTokens: 1256, outputTokens: 1674 };
}

function lookup(observed: PaidObservation, created: Date, override: Record<string, unknown> = {}): typeof fetch {
  return async (input, init) => {
    assert.equal(String(input), `https://openrouter.ai/api/v1/generation?id=${observed.generationId}`);
    assert.equal(init?.method, undefined);
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${apiKey}`);
    assert.equal(init?.redirect, 'error');
    return Response.json({ data: { id: observed.generationId, model: 'openai/gpt-6.1-terra-20261026', provider_name: 'Google',
      native_tokens_prompt: observed.inputTokens, native_tokens_completion: observed.outputTokens, finish_reason: 'stop',
      created_at: created.toISOString(), total_cost: observed.costMicros / 1_000_000, is_byok: false, ...override } });
  };
}

test('F09 holds and settlements are atomic and idempotent under concurrency, including unknown charges and a sticky spend lock', async () => {
  const { db, client } = connection;
  const reserve = (id: string, estimateMicros: number) => inTransaction(client, async session => {
    const startedAt = new Date();
    await holdPaidStoryboard(db, session, id, terra, { estimateMicros, requestHash: key(id) });
    await bindPaidStoryboardAttempt(db, session, id, `attempt-${id}`, startedAt);
    return startedAt;
  });
  const observed = charge('gen-first-mock', 10_321), time = await reserve('job_first', 33_677);
  await assert.rejects(settlePaidStoryboard(connection, 'job_first', apiKey, async () => assert.fail('missing observation reached provider')),
    { code: 'PAID_SETTLEMENT_CONFLICT' });
  const observe = (id: string, details: PaidObservation) => inTransaction(client,
    session => observePaidStoryboard(db, session, id, `attempt-${id}`, details));
  await observe('job_first', observed);
  for (const invalid of [{ id: 'gen-wrong' }, { total_cost: 0.001 }, { is_byok: true }, { finish_reason: null },
    { cancelled: true }, { provider_name: 'Other' }, { native_tokens_prompt: 100 },
    { created_at: new Date(time.getTime() - 2000).toISOString() }]) {
    await assert.rejects(settlePaidStoryboard(connection, 'job_first', apiKey, lookup(observed, time, invalid)),
      { code: 'PAID_SETTLEMENT_CONFLICT' });
  }
  await assert.rejects(settlePaidStoryboard(connection, 'job_first', 'different-key', async () => assert.fail('wrong key reached provider')),
    { code: 'PAID_SETTLEMENT_CONFLICT' });
  await assert.rejects(settlePaidStoryboard(connection, 'job_first', apiKey, async () => new Response(null, { status: 404 })),
    { code: 'PAID_SETTLEMENT_CONFLICT' });
  await assert.rejects(settlePaidStoryboard(connection, 'job_first', apiKey, async () => {
    throw new DOMException('Timed out', 'TimeoutError');
  }), { code: 'PAID_SETTLEMENT_CONFLICT' });
  assert.equal((await paidStoryboardBudget(db)).committedMicros, 33_677);
  const settlements = await Promise.all([1, 2, 3].map(() => settlePaidStoryboard(connection, 'job_first', apiKey, lookup(observed, time))));
  assert.equal(settlements.filter(result => !result.replayed).length, 1);
  assert.equal(settlements.reduce((sum, result) => sum + result.releasedMicros, 0), 23_356);
  assert.equal((await paidStoryboardBudget(db)).committedMicros, 10_321);
  assert.deepEqual(await settlePaidStoryboard(connection, 'job_first', apiKey, async () => assert.fail('replay reached provider')),
    { actualMicros: 10_321, releasedMicros: 0, replayed: true });

  const admissions = await Promise.allSettled(['job_a', 'job_b'].map(id => reserve(id, 50_000)));
  assert.equal(admissions.filter(result => result.status === 'fulfilled').length, 1);
  const winner = admissions[0].status === 'fulfilled' ? 0 : 1;
  const winningJob = winner === 0 ? 'job_a' : 'job_b';
  const denied = admissions[1 - winner];
  assert.equal(denied.status, 'rejected');
  assert.equal(denied.reason.code, 'PAID_BUDGET_EXHAUSTED');
  assert.equal((await paidStoryboardBudget(db)).committedMicros, 60_321);
  await assert.rejects(observe(winningJob, observed), { code: 11000 });
  const second = charge('gen-second-mock', 9_626);
  await observe(winningJob, second);
  const result = admissions[winner];
  assert.equal(result.status, 'fulfilled');
  if (result.status !== 'fulfilled') assert.fail('missing admission');
  const [settled, admission] = await Promise.all([settlePaidStoryboard(connection, winningJob, apiKey, lookup(second, result.value)),
    reserve('job_parallel', 39_679)]);
  assert.ok(admission instanceof Date);
  assert.equal(settled.releasedMicros, 40_374);
  assert.equal((await paidStoryboardBudget(db)).committedMicros, 59_626);

  const third = charge('gen-third-mock', 5_000);
  await observe('job_parallel', third);
  await inTransaction(client, session => closePaidStoryboardBudget(db, session));
  await assert.rejects(settlePaidStoryboard(connection, 'job_parallel', apiKey, lookup(third, admission)), { code: 'PAID_BUDGET_EXHAUSTED' });
  await assert.rejects(reserve('job_closed', 1), { code: 'PAID_BUDGET_EXHAUSTED' });
  assert.deepEqual(await paidStoryboardBudget(db), { committedMicros: 59_626, availableMicros: 0, closed: true });
});

test('F09 historical backfill requires the complete verified one-dispatch batch and preserves usage history', async () => {
  const { client } = connection, db = client.db('storyboard_legacy_test');
  await setupIdeas(db);
  await setupStoryboards(db);
  await setupPaidStoryboardSettlement(db);
  const now = new Date(), finishedAt = new Date(now.getTime() + 1000), deadlineAt = new Date(now.getTime() + 150_000);
  const ownerId = 'owner-legacy', projectId = 'project-legacy';
  const records = <T extends Document = Document>(name: string) => db.collection<T & { _id: string }>(name);
  const entries: LegacyPaidEntry[] = [];
  for (const [suffix, actualMicros] of [['first', 10321], ['second', 9626]] as const) {
    const jobId = `job_${suffix}`, permit = `fixture-permit-${suffix}`, requestHash = key(`quote-${suffix}`);
    const observed = { ...charge(`gen-legacy-${suffix}`, actualMicros), outputTokens: suffix === 'first' ? 1813 : 1674 };
    const common = { schemaVersion: 1, ownerId, projectId, createdAt: now, updatedAt: now };
    const inputSnapshot = { sourceDraftRevision: 1, config: brief, context: [], model: terra, mode: 'live',
      promptVersion: 'storyboard-v1', registryVersion: 'semantic-v1', permitHash: key(permit) };
    const error = planningError(jobId, 'PROVIDER_RESPONSE_INVALID', 'Fixture response invalid.');
    const job = { ...common, _id: jobId, inputHash: key(inputSnapshot), deadlineAt, error };
    await inTransaction(client, async session => {
      await reservePaidStoryboard(db, session, 33_677);
      await records('jobs').insertOne({ ...job, type: 'storyboard', inputSnapshot, state: 'needs_input', stage: 'finalize',
        revision: 3, executionAttempt: 1, progress: {}, finishedAt }, { session });
      await records('outbox').insertOne({ ...common, _id: `evt_${suffix}`, eventId: `evt_${suffix}`, aggregateId: jobId,
        eventType: 'storyboard.requested', payloadIds: { jobId, projectId }, state: 'pending', attempts: 0, availableAt: now }, { session });
      await records('commands').insertOne({ ...common, _id: `cmd_${suffix}`, scope: livePermitScope, idempotencyKey: permit,
        requestHash, state: 'accepted', responseStatus: 202, responseBody: { paidRequestHash: requestHash, estimateMicros: 33_677 },
        resourceIds: [jobId] }, { session });
      await recordPlanningStart(db, job, session, now);
      await recordPlanningFinish(db, job, session, finishedAt, { state: 'needs_input', error,
        usage: { inputTokens: observed.inputTokens, outputTokens: observed.outputTokens, totalTokens: observed.inputTokens + observed.outputTokens } });
    });
    const { keyHash: _keyHash, ...entry } = observed;
    entries.push({ ...entry, jobId, estimateMicros: 33_677 });
  }
  const fetcher: typeof fetch = (url, init) => {
    const entry = entries.find(item => String(url).endsWith(item.generationId));
    assert.ok(entry);
    return lookup({ ...entry, keyHash: paidKeyHash(apiKey) }, now)(url, init);
  };
  const scoped = { db, client };
  const forbidden = async () => assert.fail('duplicate evidence reached provider');
  await assert.rejects(reconcileLegacyPaidStoryboards(scoped, [entries[0], entries[0]], apiKey, forbidden),
    { code: 'PAID_SETTLEMENT_CONFLICT' });
  await assert.rejects(reconcileLegacyPaidStoryboards(scoped, [entries[0], { ...entries[1], generationId: entries[0].generationId }],
    apiKey, forbidden), { code: 'PAID_SETTLEMENT_CONFLICT' });
  await assert.rejects(reconcileLegacyPaidStoryboards(scoped, entries.slice(0, 1), apiKey, fetcher), { code: 'PAID_SETTLEMENT_CONFLICT' });
  await assert.rejects(reconcileLegacyPaidStoryboards(scoped, entries, apiKey, (url, init) => String(url).endsWith('second')
    ? Promise.resolve(new Response(null, { status: 404 })) : fetcher(url, init)), { code: 'PAID_SETTLEMENT_CONFLICT' });
  assert.equal((await paidStoryboardBudget(db)).committedMicros, 67_354);
  const holds = records('storyboardPaidHolds');
  assert.equal(await holds.countDocuments(), 0);
  // Both entries share a source. Fail the second settlement after the first credit
  // and both ledger updates have run inside the transaction.
  const fault = await holds.createIndex({ source: 1 }, {
    unique: true, partialFilterExpression: { settledAt: { $exists: true } }
  });
  try {
    await assert.rejects(reconcileLegacyPaidStoryboards(scoped, entries, apiKey, fetcher), { code: 'PAID_SETTLEMENT_CONFLICT' });
    assert.equal(await holds.countDocuments(), 0);
    assert.equal((await paidStoryboardBudget(db)).committedMicros, 67_354);
  } finally {
    await holds.dropIndex(fault);
  }
  const beforeAttempts = await records('stageAttempts').find().sort({ _id: 1 }).toArray();
  const batches = await Promise.all([
    reconcileLegacyPaidStoryboards(scoped, entries, apiKey, fetcher),
    reconcileLegacyPaidStoryboards(scoped, entries, apiKey, fetcher)
  ]);
  assert.deepEqual(batches.map(batch => batch.reduce((sum, item) => sum + item.releasedMicros, 0)).sort(), [0, 47_407]);
  assert.deepEqual(await paidStoryboardBudget(db), { committedMicros: 19_947, availableMicros: 80_053, closed: false });
  await inTransaction(client, session => holdPaidStoryboard(db, session, 'job_later', terra,
    { estimateMicros: 33_993, requestHash: key('later-quote') }));
  const replay = await reconcileLegacyPaidStoryboards(scoped, entries, apiKey, fetcher);
  assert.ok(replay.every(item => item.replayed && item.releasedMicros === 0));
  assert.deepEqual(await paidStoryboardBudget(db), { committedMicros: 53_940, availableMicros: 46_060, closed: false });
  assert.deepEqual(await records('stageAttempts').find().sort({ _id: 1 }).toArray(), beforeAttempts);
  assert.equal(await records('commands').countDocuments(), 2);
});
