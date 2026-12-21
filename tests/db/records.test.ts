import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Long } from 'mongodb';
import { fixture } from '../../src/pipeline/fixture.ts';
import { key } from '../../src/pipeline/hash.ts';
import { readDatabaseConfig } from '../../src/db/config.ts';
import {
  configSchema, toEngineInput, engineContentSchema, draftRecordSchema, commandSchema, projectSchema, validateRecord
} from '../../src/db/records.ts';

const base = { _id: 'draft_1', schemaVersion: 1 as const, createdAt: new Date(), updatedAt: new Date() };
const config = configSchema.parse({ topic: '', notes: '', script: '', audience: '', category: 'interesting_facts',
  targetSeconds: 30, voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal' });

test('explicit server-only database config separates runtime and migration credentials and redacts invalid URI', () => {
  assert.throws(() => readDatabaseConfig({}), /DB|Set MONGODB_URI/);
  assert.throws(() => readDatabaseConfig({ MONGODB_URI: 'private-value', MONGODB_DATABASE: 'videocraft_dev' }), e =>
    e instanceof Error && !e.message.includes('private-value'));
  assert.throws(() => readDatabaseConfig({ MONGODB_URI: 'mongodb://localhost', MONGODB_DATABASE: 'admin' }), /explicit application database/);
  assert.throws(() => readDatabaseConfig({ MONGODB_URI: 'mongodb://localhost', MONGODB_DATABASE: 'videocraft_dev' }, 'migration'), /MONGODB_MIGRATION_URI/);
  const env = { MONGODB_URI: 'mongodb://localhost:27017', MONGODB_MIGRATION_URI: 'mongodb://localhost:27018', MONGODB_DATABASE: 'videocraft_dev' };
  assert.equal(readDatabaseConfig(env, 'migration').uri, env.MONGODB_MIGRATION_URI);
  const browserCondition = spawnSync(process.execPath, ['--input-type=module', '-e', "import('./src/db/client.ts')"], { encoding: 'utf8' });
  assert.notEqual(browserCondition.status, 0);
  assert.match(browserCondition.stderr, /server-only|Server Component/i);
});

test('blank draft is structurally valid; input conversion preserves approved API spellings and script-only input', () => {
  assert.throws(() => toEngineInput(config), /topic or script/);
  assert.equal(toEngineInput({ ...config, script: 'A valid supplied script.' }).theme, 'clean');
  assert.equal(toEngineInput({ ...config, topic: 'A topic' }).category, 'interesting-facts');
  assert.equal(configSchema.safeParse({ ...config, notes: 'a'.repeat(10001), script: 'b'.repeat(10000) }).success, false);
  assert.equal(configSchema.safeParse({ ...config, audience: '😀'.repeat(200) }).success, true);
  const draft = { ...base, ownerId: 'user_1', projectId: 'prj_1', revision: 1, config, editablePlan: null, stale: true,
    contentHash: key({ config, editablePlan: null }), canonicalizationVersion: 1, validation: { valid: false, issues: [] } };
  assert.equal(validateRecord(draftRecordSchema, draft).contentHash, draft.contentHash);
  assert.throws(() => validateRecord(draftRecordSchema, { ...draft, contentHash: '0'.repeat(64) }), /validation/);
  assert.throws(() => validateRecord(draftRecordSchema, { ...draft, validation: { valid: true, issues: [] } }), /validation/);
});

test('persisted engine content reuses the existing strict scene/semantic validators and stable hashes', async () => {
  const { ownerId, projectId, versionId, parentVersionId, ...content } = await fixture('water-atlas-p12');
  assert.deepEqual(engineContentSchema.parse(content), content);
  const broken = structuredClone(content);
  broken.scenes[0].composition!.beats[0].targetId = 'missing';
  assert.equal(engineContentSchema.safeParse(broken).success, false);
  const changed = { ...content, scenes: [...content.scenes].reverse() };
  assert.notEqual(key(content), key(changed));
  assert.equal(key(content), key(JSON.parse(JSON.stringify(content))));
});

test('record validation enforces BSON Long revisions and receipt/document size limits', () => {
  const project = { ...base, ownerId: 'user_1', title: 'Untitled', revision: 1, draftRevision: 1, contentRevision: Long.ONE, conversationId: 'cnv_1',
    deletedAt: null, flags: { drafts: true, generating: false, ready: false, scheduled: false, published: false, needsAttention: false } };
  assert.ok(validateRecord(projectSchema, project).contentRevision.equals(Long.ONE));
  assert.throws(() => validateRecord(projectSchema, { ...project, contentRevision: 1 }), /validation/);
  const receipt = { ...base, ownerId: 'user_1', scope: 'POST /api/projects', idempotencyKey: 'a'.repeat(16),
    requestHash: 'a'.repeat(64), state: 'accepted', responseStatus: 201, responseBody: { data: 'x'.repeat(33000) }, resourceIds: [] };
  assert.throws(() => validateRecord(commandSchema, receipt), /size limit/);
});
