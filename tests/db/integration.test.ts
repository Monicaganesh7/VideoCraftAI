import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Long, MongoServerError, type Db, type Document } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createDatabaseConnection, inTransaction, type DatabaseConnection } from '../../src/db/client.ts';
import { initializeDatabase, migrationChecksum, migrationName } from '../../src/db/migrations.ts';
import { foundationDefinitions, migrationDefinition } from '../../src/db/schema.ts';
import { commandRepository, insertProjectRecords, preferenceRepository, projectRepository, readProjectDraft, replaceProjectDraft } from '../../src/db/repositories.ts';
import { configSchema, draftRecordSchema, type DraftRecord, type ProjectRecord, type ConversationRecord } from '../../src/db/records.ts';
import { key } from '../../src/pipeline/hash.ts';
import { fixture } from '../../src/pipeline/fixture.ts';

let replica: MongoMemoryReplSet;
let pool: ReturnType<typeof createDatabaseConnection>;
let connection: DatabaseConnection;
let db: Db;
before(async () => {
  replica = await MongoMemoryReplSet.create({
    binary: { version: '8.0.12', downloadDir: path.resolve('runs/mongodb-binaries') },
    replSet: { count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger' }
  });
  pool = createDatabaseConnection({ uri: replica.getUri(), database: 'videocraft_f02_test' });
  connection = await pool.get();
  db = connection.db;
  await initializeDatabase(db);
});
after(async () => { await pool?.close(); await replica?.stop(); });

const base = (_id: string) => ({ _id, schemaVersion: 1 as const, createdAt: new Date(), updatedAt: new Date() });
const collection = (name: string) => db.collection<Document & { _id: string }>(name);
const code = (n: number) => (e: unknown) => e instanceof MongoServerError && e.code === n;
const blank = configSchema.parse({ topic: '', notes: '', script: '', audience: '', category: 'educational',
  targetSeconds: 30, voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal' });
function projectRecords(ownerId: string, suffix: string) {
  const projectId = 'prj_' + suffix;
  const project: ProjectRecord = { ...base(projectId), ownerId, title: 'Untitled video', revision: 1, draftRevision: 1, contentRevision: Long.ONE,
    conversationId: 'cnv_' + suffix, deletedAt: null, flags: { drafts: true, generating: false, ready: false, scheduled: false, published: false, needsAttention: false } };
  const draft: DraftRecord = { ...base('dft_' + suffix), ownerId, projectId, revision: 1, config: blank, editablePlan: null,
    stale: true, contentHash: key({ config: blank, editablePlan: null }), canonicalizationVersion: 1, validation: { valid: false, issues: [] } };
  const conversation: ConversationRecord = { ...base(project.conversationId), ownerId, projectId, kind: 'project', nextSequence: Long.ONE };
  return { project, draft, conversation };
}

test('replica set migration is repeatable; exact initial validators and indexes are present', async () => {
  const result = await initializeDatabase(db);
  assert.equal(result.state, 'verified');
  const definitions = [migrationDefinition, ...foundationDefinitions];
  assert.deepEqual((await db.listCollections({}, { nameOnly: true }).toArray()).map(r => r.name).sort(), definitions.map(d => d.name).sort());
  for (const definition of definitions) {
    const info = await db.listCollections({name: definition.name}, {nameOnly:false}).next();
    assert.equal(info?.options?.validationLevel, 'strict');
    assert.equal(info?.options?.validationAction, 'error');
    assert.deepEqual((await db.collection(definition.name).indexes()).map(i => i.name).sort(), ['_id_', ...definition.indexes.map(i => i.name)].sort());
  }
  const checkpoint = await collection('schemaMigrations').findOne({ _id: migrationName });
  assert.equal(checkpoint?.checksum, migrationChecksum);
  assert.equal(checkpoint?.state, 'completed');
  assert.equal((await pool.get()).client, connection.client);
  const [a, b] = await Promise.all([pool.get(), pool.get()]);
  assert.equal(a.client, b.client);
});

test('operator setup runs against replica set and connection lifecycle is reusable', async () => {
  const result = spawnSync(process.execPath, ['--conditions=react-server', 'scripts/db-setup.ts'], {
    env: { ...process.env, MONGODB_MIGRATION_URI: replica.getUri(), MONGODB_DATABASE: db.databaseName },
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.state, 'verified');
  assert.equal(report.transactionRead, 'passed');
  assert.ok(!result.stdout.includes(replica.getUri()));
  const runtime = spawnSync(process.execPath, ['--conditions=react-server', 'scripts/db-check.ts'], {
    env: { ...process.env, MONGODB_URI: replica.getUri(), MONGODB_DATABASE: db.databaseName },
    encoding: 'utf8'
  });
  assert.equal(runtime.status, 0, runtime.stderr);
  assert.equal(JSON.parse(runtime.stdout).transactionRead,'passed');
  const local = createDatabaseConnection({ uri: replica.getUri(), database: db.databaseName });
  try {
    const first = await local.get();
    await local.close();
    const second = await local.get();
    assert.notEqual(first.client, second.client);
    assert.equal((await second.db.command({ping:1})).ok,1);
  } finally { await local.close(); }
  const invalid = createDatabaseConnection({uri:'mongodb://user:private-value@%',database:db.databaseName});
  try {
    for(let attempt=0;attempt<2;attempt++) await assert.rejects(invalid.get(), e => e instanceof Error && !e.message.includes('private-value'));
  } finally { await invalid.close(); }
});

test('MongoDB enforces strict fields, BSON types, partial uniqueness and TTL index', async () => {
  const access = (id: string,email: string) => ({ ...base(id), normalizedEmail: email, enabled: false, provisioningState: 'pending' });
  await collection('internalAccess').insertOne(access('acc_1','one@example.test'));
  await collection('internalAccess').insertOne(access('acc_2','two@example.test'));
  await assert.rejects(collection('internalAccess').insertOne(access('acc_dup','one@example.test')), code(11000));
  await assert.rejects(collection('internalAccess').insertOne({ ...access('acc_bad','UPPER@example.test'), password: 'invalid' }), code(121));
  await assert.rejects(collection('internalAccess').insertOne({ ...access('acc_date','date@example.test'), createdAt: '2026-01-01' }), code(121));
  await assert.rejects(collection('internalAccess').insertOne({ ...access('acc_active','active@example.test'), provisioningState: 'active' }), code(121));
  const invitation = { invitationHash: 'a'.repeat(64), invitationExpiresAt: new Date(Date.now()+60000) };
  await collection('internalAccess').insertOne({ ...access('acc_3','three@example.test'), ...invitation });
  await assert.rejects(collection('internalAccess').insertOne({ ...access('acc_4','four@example.test'), ...invitation }), code(11000));
  const indexes = await collection('rateLimitBuckets').indexes();
  assert.equal(indexes.find(i=>i.name==='rate_expiry')?.expireAfterSeconds,0);
  assert.equal((await initializeDatabase(db)).state,'verified');
  assert.equal(await collection('internalAccess').countDocuments(),3);
});

test('atomic initial project and receipt, cross-owner and deleted-parent denial, CAS and rollback', async () => {
  const records = projectRecords('user_a','one');
  await inTransaction(connection.client, async session => {
    await insertProjectRecords(db,'user_a',records,session);
    await commandRepository(db,'user_a').insert({ ...base('cmd_1'), ownerId:'user_a', projectId:records.project._id,
      scope:'POST /api/projects', idempotencyKey:'request-key-0001', requestHash:'a'.repeat(64), state:'accepted', responseStatus:201,
      responseBody:{data:{id:records.project._id}}, resourceIds:[records.project._id] },session);
  });
  assert.equal((await projectRepository(db,'user_a').list()).items.length,1);
  assert.equal((await projectRepository(db,'user_b').list()).items.length,0);
  assert.equal(await projectRepository(db,'user_b').find(records.project._id),null);
  assert.equal(await readProjectDraft(connection,'user_b',records.project._id),null);
  const loaded = (await readProjectDraft(connection,'user_a',records.project._id))!;
  const nextConfig = { ...loaded.config, topic:'A new topic' };
  const next = { ...loaded, revision:2, config:nextConfig, contentHash:key({config:nextConfig,editablePlan:null}),updatedAt:new Date() };
  const results = await Promise.all([replaceProjectDraft(connection,'user_a',records.project._id,1,next),replaceProjectDraft(connection,'user_a',records.project._id,1,next)]);
  assert.deepEqual(results.sort(),[false,true]);
  const current = (await projectRepository(db,'user_a').find(records.project._id))!;
  assert.equal(current.draftRevision,2);
  assert.ok(current.contentRevision.equals(Long.fromNumber(2)));
  await collection('projects').updateOne({_id: records.project._id},{$set:{deletedAt:new Date()}});
  assert.equal(await readProjectDraft(connection,'user_a',records.project._id),null);
  const rejected = projectRecords('user_a','rollback');
  await assert.rejects(inTransaction(connection.client, async session => {
    await insertProjectRecords(db,'user_a',rejected,session);
    throw Error('abort test');
  }),/abort test/);
  assert.equal(await collection('projects').countDocuments({_id:rejected.project._id}),0);
  assert.equal(await collection('drafts').countDocuments({projectId:rejected.project._id}),0);
  assert.equal(await collection('conversations').countDocuments({projectId:rejected.project._id}),0);
});

test('raw Mongo validates nested engine schema and combined input bounds', async () => {
  const records = projectRecords('user_c','engine');
  const { ownerId, projectId, versionId, parentVersionId, ...content } = await fixture('water-atlas-p12');
  const draft = { ...records.draft, editablePlan: content, contentHash: key({config:records.draft.config,editablePlan:content}) };
  draftRecordSchema.parse(draft);
  await collection('drafts').insertOne(draft);
  const bad = structuredClone(content);
  Object.assign(bad.scenes[0].visual.objects[0], { executable: 'bad' });
  await assert.rejects(collection('drafts').updateOne({_id:draft._id},{$set:{editablePlan:bad}}),code(121));
  await assert.rejects(collection('drafts').updateOne({_id:draft._id},{$set:{'config.notes':'a'.repeat(10001),'config.script':'b'.repeat(10000)}}),code(121));
  await assert.rejects(collection('projects').insertOne({ ...records.project, contentRevision:1 }),code(121));
  await assert.rejects(collection('commands').insertOne({ ...base('cmd_large'), ownerId:'user_c', scope:'POST /api/projects',
    idempotencyKey:'too-large-000001', requestHash:'b'.repeat(64), state:'accepted', responseStatus:201,
    responseBody:{data:'a'.repeat(33000)}, resourceIds:[] }),code(121));
});

test('preference CAS and unique owner translate duplicates to safe conflict', async () => {
  const repo = preferenceRepository(db,'user_pref');
  const pref = { ...base('pref_1'), ownerId:'user_pref', revision:1, timezone:'Asia/Kolkata', defaultVoicePreset:'indian-english-female' as const };
  await repo.insert(pref);
  await assert.rejects(repo.insert({...pref,_id:'pref_2'}),/unique record/);
  assert.equal(await preferenceRepository(db,'someone_else').find(),null);
  assert.equal(await repo.compareAndSet(1,{timezone:'UTC',defaultVoicePreset:'indian-english-male'}),true);
  assert.equal(await repo.compareAndSet(1,{timezone:'UTC',defaultVoicePreset:'indian-english-female'}),false);
});

test('migration rejects changed checksum, resumes expired lease and detects drift without rewriting records', async () => {
  const migration = collection('schemaMigrations');
  await migration.updateOne({_id:migrationName},{$set:{checksum:'f'.repeat(64)}});
  await assert.rejects(initializeDatabase(db),/checksum differs/);
  await migration.updateOne({_id:migrationName},{$set:{checksum:migrationChecksum,state:'running','lease.until':new Date(Date.now()+60000)}});
  await assert.rejects(initializeDatabase(db),/Another migration is active/);
  await migration.updateOne({_id:migrationName},{$set:{checksum:migrationChecksum,state:'running', 'lease.until':new Date(0)}});
  assert.equal((await initializeDatabase(db)).state,'completed');
  await db.collection('projects').dropIndex('project_list');
  await assert.rejects(initializeDatabase(db),/Index differs/);
  await db.collection('projects').createIndex({ ownerId:1,deletedAt:1,updatedAt:-1,_id:-1 },{name:'project_list'});
  assert.equal((await initializeDatabase(db)).state,'verified');
});
