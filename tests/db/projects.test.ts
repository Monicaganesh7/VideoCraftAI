import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Long } from 'mongodb';
import { issueInvitation, newInvitation, disableAccess } from '../../src/auth/admission.ts';
import { createAuth } from '../../src/auth/engine.ts';
import { handleSession, type AuthDependencies } from '../../src/auth/http.ts';
import { setupAuth } from '../../src/auth/setup.ts';
import { createDatabaseConnection, inTransaction } from '../../src/db/client.ts';
import { preferenceRepository, readProjectDraft, replaceProjectDraft } from '../../src/db/repositories.ts';
import type { CommandRecord, MigrationRecord, ProjectRecord } from '../../src/db/records.ts';
import { key } from '../../src/pipeline/hash.ts';
import { fixture } from '../../src/pipeline/fixture.ts';
import { encodeProjectCursor } from '../../src/projects/cursor.ts';
import { handleProject } from '../../src/projects/http.ts';
import { setupProjectCleanup, setupIdeas, setupPaidStoryboardSettlement, setupReviews, setupStoryboards, setupVoiceCatalog } from '../../src/projects/setup.ts';
import { saveIdeaDraft } from '../../src/projects/drafts.ts';
import { validateRevision, revisionFixture } from '../../src/storyboards/revisions.ts';
import { storyboardService } from '../../src/storyboards/service.ts';
import { storyboardProvider, StoryboardProviderError } from '../../src/storyboards/provider.ts';
import { paidModelIds, paidRequest } from '../../src/storyboards/paid.ts';
import { reservePaidStoryboard } from '../../src/storyboards/paid-budget.ts';
import { storyboardDailyLimit } from '../../src/storyboards/limits.ts';
import { brief, metadata, output, pilotEnv, providerOutput } from './storyboard-fixture.ts';
import { ideaService } from '../../src/ideas/service.ts';
import { brainstormProvider, type BrainstormInput, type BrainstormProvider } from '../../src/ideas/provider.ts';
import { registerVoiceSample, grantVoiceSample, readVoiceSample } from '../../src/ideas/voices.ts';
import { execFileSync } from 'node:child_process';
import { mediaBin } from '../../src/validation/audio.ts';
import { setupMedia } from '../../src/projects/setup.ts';
import { uploadAsset, recoverAsset } from '../../src/storage/assets.ts';
import { authorizeMedia } from '../../src/storage/authorize.ts';
import { authorizeAsset } from '../../src/storage/grants.ts';
import { deliver } from '../../workers/media/index.ts';
import { r2Store } from '../../src/storage/r2.ts';

const origin = 'https://projects.example.test';
const config = { origin, secure: true, secret: 'disposable-project-tests-'.repeat(3) };
type Owner = { id: string; email: string; cookie: string };
let replica: MongoMemoryReplSet;
let pool: ReturnType<typeof createDatabaseConnection>;
let dependencies: AuthDependencies;
let first: Owner;
let second: Owner;
const deps = async () => dependencies;
const database = () => dependencies.connection.db;
const projects = () => database().collection<ProjectRecord>('projects');
const headers = { Origin: origin, 'Content-Type': 'application/json' };
const testKey = (name: string) => 'project-api-test-' + name;

async function register(email: string): Promise<Owner> {
  const invitation = newInvitation();
  await issueInvitation(dependencies.connection, email, invitation, new Date(Date.now() + 600_000));
  const request = new Request(origin + '/api/session/sign-up', {
    method: 'POST', headers, body: JSON.stringify({ name: 'Project Test', email, password: 'disposable account password', invitation })
  });
  const response = await handleSession(request, 'sign-up', deps);
  assert.equal(response.status, 201);
  const { data } = await response.json();
  return { id: data.workspaceId, email, cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') };
}

before(async () => {
  replica = await MongoMemoryReplSet.create({
    binary: { version: '8.0.12', downloadDir: path.resolve('runs/mongodb-binaries') },
    replSet: { count: 1, ip: '127.0.0.1' }
  });
  pool = createDatabaseConnection({ uri: replica.getUri(), database: 'videocraft_f05_test' });
  const connection = await pool.get();
  await setupAuth(connection, config);
  dependencies = { connection, config, auth: createAuth(connection, config) };
  first = await register('first@example.test');
  second = await register('second@example.test');
});
after(async () => { await pool?.close(); await replica?.stop(); });

type Action = Parameters<typeof handleProject>[1];
const methods = {
  list: 'GET', create: 'POST', read: 'GET', patch: 'PATCH', delete: 'DELETE', 'cleanup-status': 'GET',
  'draft-read': 'GET', 'draft-patch': 'PATCH', messages: 'GET', brainstorm: 'POST', 'idea-select': 'POST', voices: 'GET', 'voice-grant': 'POST',
  'storyboard-generate': 'POST', 'storyboard-list': 'GET', 'storyboard-read': 'GET', 'storyboard-apply': 'POST', 'storyboard-approve': 'POST', 'storyboard-revise': 'POST'
};
function call(action: Action, owner?: Owner, options: {
  id?: string; query?: string; body?: object | string; idempotencyKey?: string; origin?: string; contentType?: string;
} = {}) {
  const url = origin + (action === 'cleanup-status' ? '/api/jobs' : '/api/projects') +
    (options.id ? '/' + encodeURIComponent(options.id) : '') +
    (action === 'draft-read' || action === 'draft-patch' ? '/draft' : '') + (options.query ?? '');
  return handleProject(new Request(url, {
    method: methods[action],
    headers: {
      Origin: options.origin ?? origin,
      'Content-Type': options.contentType ?? 'application/json',
      ...(owner ? { Cookie: owner.cookie } : {}),
      ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {})
    },
    body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body)
  }), action, options.id, deps);
}

async function expectError(response: Response, status: number, code: string) {
  const { error } = await response.json();
  assert.equal(response.status, status, error?.code);
  assert.equal(error.code, code);
  assert.equal(error.requestId, response.headers.get('X-Request-Id'));
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  return error;
}

async function create(owner: Owner, name: string, body: object = {}) {
  const response = await call('create', owner, { body, idempotencyKey: testKey(name) });
  const { data, meta, error } = await response.json();
  assert.equal(response.status, 201, error?.code);
  assert.equal(response.headers.get('Location'), '/api/projects/' + data.id);
  assert.equal(response.headers.get('X-Request-Id'), meta.requestId);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  return data;
}

test('create snapshots preference and atomically creates the project, blank draft, conversation and receipt', async () => {
  const preference = preferenceRepository(database(), first.id);
  assert.ok(await preference.compareAndSet(1, { timezone: 'Asia/Kolkata', defaultVoicePreset: 'indian-english-male' }));
  const project = await create(first, 'initial', { title: '  Example 🎬  ' });
  assert.equal(project.title, 'Example 🎬');
  assert.equal(project.revision, 1);
  assert.equal(project.draftRevision, 1);
  assert.equal(project.activeJobId, null);
  assert.equal(project.currentStoryboardId, null);
  assert.equal(project.latestReadyVideoId, null);
  assert.equal(project.selectedVideoId, null);
  assert.equal(project.flags.drafts, true);
  assert.equal(project.ownerId, undefined);
  assert.equal(project.contentRevision, undefined);
  const draft = await readProjectDraft(dependencies.connection, first.id, project.id);
  assert.ok(draft);
  assert.equal(draft.config.voicePreset, 'indian-english-male');
  assert.deepEqual(draft.validation, { valid: false, issues: [] });
  assert.equal(draft.editablePlan, null);
  assert.equal(draft.config.topic, '');
  assert.equal(draft.contentHash, key({ config: draft.config, editablePlan: null }));
  const conversation = await database().collection<{ _id: string }>('conversations').findOne({
    _id: project.conversationId, projectId: project.id, ownerId: first.id
  });
  assert.ok(conversation);
  const receipt = await database().collection<CommandRecord>('commands').findOne({ projectId: project.id });
  assert.equal(receipt?.resourceIds.length, 3);

  const replay = await call('create', first, { body: { title: 'Example 🎬' }, idempotencyKey: testKey('initial') });
  assert.equal(replay.status, 201);
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
  assert.deepEqual((await replay.json()).data, project);
  await expectError(await call('create', first, { body: { title: 'Other' }, idempotencyKey: testKey('initial') }),
    409, 'IDEMPOTENCY_KEY_REUSED');
  assert.equal((await create(second, 'initial')).title, 'Untitled video');
});

test('strict request contracts and mutation origins reject invalid inputs without consuming a creation key', async () => {
  await expectError(await call('list'), 401, 'UNAUTHENTICATED');
  const idempotencyKey = testKey('validation');
  await expectError(await call('create', first, { body: {}, idempotencyKey, origin: 'https://foreign.example.test' }), 403, 'ORIGIN_NOT_ALLOWED');
  await expectError(await call('create', first, { body: {}, idempotencyKey, contentType: 'text/plain' }), 415, 'UNSUPPORTED_MEDIA_TYPE');
  await expectError(await call('create', first, { body: '{', idempotencyKey }), 400, 'MALFORMED_JSON');
  await expectError(await call('create', first, { body: { title: 'x'.repeat(256 * 1024) }, idempotencyKey }), 413, 'PAYLOAD_TOO_LARGE');
  await expectError(await call('create', first, { body: { ownerId: second.id }, idempotencyKey }), 422, 'VALIDATION_FAILED');
  await expectError(await call('create', first, { body: { title: '🎬'.repeat(101) }, idempotencyKey }), 422, 'VALIDATION_FAILED');
  await expectError(await call('create', first, { body: { title: '\ud800' }, idempotencyKey }), 422, 'VALIDATION_FAILED');
  await expectError(await call('create', first, { body: {} }), 422, 'VALIDATION_FAILED');
  assert.equal((await create(first, 'validation', { title: '🎬'.repeat(100) })).title.length, 200);
});

test('concurrent creates with one key converge on one project and its initial records', async () => {
  const idempotencyKey = testKey('parallel');
  const body = { title: 'Parallel project' };
  const responses = await Promise.all([
    call('create', first, { body, idempotencyKey }), call('create', first, { body, idempotencyKey })
  ]);
  let originals = 0;
  for (const response of responses) {
    if (response.status === 409) await expectError(response, 409, 'COMMAND_IN_PROGRESS');
    else {
      assert.equal(response.status, 201);
      if (!response.headers.has('Idempotency-Replayed')) originals++;
    }
  }
  assert.equal(originals, 1);
  const replay = await call('create', first, { body, idempotencyKey });
  assert.equal(replay.status, 201);
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
  assert.equal(await projects().countDocuments({ ownerId: first.id, title: body.title }), 1);
});

test('listing is owner-scoped, uses overlapping flags, and paginates equal timestamps by ID', async t => {
  const a = await create(first, 'list-a');
  const b = await create(first, 'list-b');
  const c = await create(first, 'list-c');
  await projects().updateMany({ _id: { $in: [a.id, b.id, c.id] } }, {
    $set: { updatedAt: new Date('2050-01-01T00:00:00.000Z'), 'flags.needsAttention': true }
  });
  const expected = [a.id, b.id, c.id].sort().reverse();
  const page1 = await (await call('list', first, { query: '?filter=needs_attention&limit=2' })).json();
  assert.deepEqual(page1.data.map((entry: {id: string}) => entry.id), expected.slice(0, 2));
  assert.equal(page1.page.hasMore, true);
  assert.equal(typeof page1.page.nextCursor, 'string');
  const cursorPart = '&cursor=' + page1.page.nextCursor;
  const page2 = await (await call('list', first, { query: '?filter=needs_attention&limit=2' + cursorPart })).json();
  assert.deepEqual(page2.data.map((entry: {id: string}) => entry.id), expected.slice(2));
  assert.deepEqual(page2.page, { hasMore: false, nextCursor: null });
  const drafts = await (await call('list', first, { query: '?filter=drafts' })).json();
  for (const id of expected) assert.ok(drafts.data.some((entry: {id: string}) => entry.id === id));
  const other = await (await call('list', second, { query: '?filter=needs_attention' })).json();
  assert.deepEqual(other.data, []);
  await expectError(await call('list', second, { query: '?filter=needs_attention' + cursorPart }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', first, { query: '?filter=all' + cursorPart }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', first, { query: '?filter=needs_attention' + cursorPart + 'a' }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', first, { query: '?cursor=' + 'x'.repeat(2049) }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', first, { query: '?limit=51' }), 400, 'INVALID_QUERY');
  await expectError(await call('list', first, { query: '?limit=1&limit=2' }), 400, 'INVALID_QUERY');
  const clock = t.mock.method(Date, 'now', () => 0);
  const expired = encodeProjectCursor({ updatedAt: new Date(), id: a.id }, first.id, 'all', config.secret);
  clock.mock.restore();
  await expectError(await call('list', first, { query: '?cursor=' + expired }), 400, 'INVALID_CURSOR');
});

test('title search spans pages, matches literally, respects ownership and binds the cursor to the query', async () => {
  const a = await create(first, 'search-a', { title: 'Orbit [3] notes' });
  const b = await create(first, 'search-b', { title: 'ORBIT [3] draft' });
  await create(first, 'search-unmatched', { title: 'Orbit 3 notes' });
  await create(second, 'search-foreign', { title: 'Orbit [3] foreign' });
  const query = '?filter=drafts&limit=1&q=' + encodeURIComponent('orbit [3]');
  const page = await (await call('list', first, { query })).json();
  assert.equal(page.data.length, 1);
  assert.equal(page.page.hasMore, true);
  const cursor = '&cursor=' + page.page.nextCursor;
  const next = await (await call('list', first, { query: query + cursor })).json();
  assert.deepEqual([page.data[0].id, next.data[0].id].sort(), [a.id, b.id].sort());
  assert.deepEqual(next.page, { hasMore: false, nextCursor: null });
  await expectError(await call('list', first, { query: '?filter=drafts&q=orbit' + cursor }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', second, { query: query + cursor }), 400, 'INVALID_CURSOR');
  await expectError(await call('list', first, { query: '?q=' + 'x'.repeat(101) }), 400, 'INVALID_QUERY');
  await expectError(await call('list', first, { query: '?q=%00' }), 400, 'INVALID_QUERY');
  const unmatched = await (await call('list', first, { query: '?q=' + encodeURIComponent('.*') })).json();
  assert.deepEqual(unmatched.data, []);
});

test('read, rename and optional selection enforce ownership and CAS with a safe conflict DTO', async () => {
  const original = await create(first, 'rename');
  const id = original.id;
  assert.deepEqual((await (await call('read', first, { id })).json()).data, original);
  await expectError(await call('read', second, { id }), 404, 'NOT_FOUND');
  await expectError(await call('patch', second, { id, body: { title: 'Foreign', expectedRevision: 1 } }), 404, 'NOT_FOUND');
  await expectError(await call('patch', first, { id, body: { expectedRevision: 1 } }), 422, 'VALIDATION_FAILED');
  const renamed = await call('patch', first, { id, body: { title: '  Renamed  ', expectedRevision: 1 } });
  assert.equal(renamed.status, 200);
  const { data } = await renamed.json();
  assert.equal(data.title, 'Renamed');
  assert.equal(data.revision, 2);
  assert.equal(data.draftRevision, 1);
  const stale = await expectError(await call('patch', first, { id, body: { title: 'Stale', expectedRevision: 1 } }),
    409, 'REVISION_CONFLICT');
  assert.deepEqual(stale.details, { currentRevision: 2, reloadUrl: '/api/projects/' + id });

  const videos = database().collection<{ _id: string; ownerId: string; projectId: string; state: string }>('videos');
  await videos.insertMany([
    { _id: 'vid_foreign', ownerId: second.id, projectId: id, state: 'approved' },
    { _id: 'vid_wrong_parent', ownerId: first.id, projectId: 'another-project', state: 'approved' },
    { _id: 'vid_unready', ownerId: first.id, projectId: id, state: 'preparing' },
    { _id: 'vid_ready', ownerId: first.id, projectId: id, state: 'ready_for_review' }
  ]);
  for (const selectedVideoId of ['vid_foreign', 'vid_wrong_parent', 'missing'])
    await expectError(await call('patch', first, { id, body: { expectedRevision: 2, selectedVideoId } }), 404, 'NOT_FOUND');
  await expectError(await call('patch', first, { id, body: { expectedRevision: 2, selectedVideoId: 'vid_unready' } }), 422, 'VIDEO_NOT_READY');
  const selected = await call('patch', first, { id, body: { expectedRevision: 2, selectedVideoId: 'vid_ready' } });
  assert.equal(selected.status, 200);
  assert.equal((await selected.json()).data.selectedVideoId, 'vid_ready');
});

test('explicit cleanup migration, confirmed deletion, status isolation and replay protect the tombstone', async () => {
  const project = await create(first, 'delete-me');
  const id = project.id;
  const idempotencyKey = testKey('delete-me');
  const body = { expectedRevision: 1, confirm: true };
  const originalDraft = await readProjectDraft(dependencies.connection, first.id, id);
  assert.ok(originalDraft);
  const deleteCall = () => call('delete', first, { id, body, idempotencyKey });
  await expectError(await deleteCall(), 503, 'SERVICE_UNAVAILABLE');
  assert.equal((await call('read', first, { id })).status, 200);
  assert.equal((await setupProjectCleanup(database())).state, 'completed');
  assert.equal((await setupProjectCleanup(database())).state, 'verified');
  await expectError(await call('delete', second, { id, body, idempotencyKey }), 404, 'NOT_FOUND');
  await expectError(await call('delete', first, { id, body: { ...body, confirm: false }, idempotencyKey }), 422, 'VALIDATION_FAILED');
  const stale = await expectError(await call('delete', first, { id, body: { ...body, expectedRevision: 2 }, idempotencyKey }),
    409, 'REVISION_CONFLICT');
  assert.equal(stale.details.currentRevision, 1);
  const deleted = await deleteCall();
  assert.equal(deleted.status, 202);
  const accepted = (await deleted.json()).data;
  assert.equal(deleted.headers.get('Location'), '/api/jobs/' + accepted.jobId);
  assert.deepEqual(accepted.resource, { kind: 'project', id });
  assert.equal(accepted.state, 'queued');
  const job = await call('cleanup-status', first, { id: accepted.jobId });
  assert.equal(job.status, 200);
  assert.deepEqual((await job.json()).data.result, { kind: 'cleanup', externalOutcomePending: false });
  await expectError(await call('cleanup-status', second, { id: accepted.jobId }), 404, 'NOT_FOUND');
  const tombstone = await projects().findOne({ _id: id });
  assert.equal(tombstone?.title, 'Deleted project');
  assert.ok(tombstone?.deletedAt);
  assert.ok(tombstone.contentRevision.equals(Long.fromInt(2)));
  assert.equal(await database().collection('drafts').countDocuments({ projectId: id }), 0);
  assert.equal(await database().collection('conversations').countDocuments({ projectId: id }), 0);
  assert.equal(await database().collection('outbox').countDocuments({ aggregateId: accepted.jobId, state: 'sent' }), 1);
  const receipts = database().collection<CommandRecord>('commands');
  assert.deepEqual((await receipts.findOne({ projectId: id, scope: 'POST /api/projects' }))?.responseBody, {});
  assert.deepEqual((await receipts.findOne({ projectId: id, scope: 'DELETE /api/projects/' + id }))?.responseBody, accepted);
  assert.equal(await replaceProjectDraft(dependencies.connection, first.id, id, 1, { ...originalDraft, revision: 2 }), false);
  await expectError(await call('read', first, { id }), 404, 'NOT_FOUND');
  await expectError(await call('patch', first, { id, body: { title: 'Resurrect', expectedRevision: 2 } }), 404, 'NOT_FOUND');
  await expectError(await call('create', first, { body: { title: 'A different title' }, idempotencyKey }), 404, 'NOT_FOUND');
  await expectError(await call('delete', first, { id, body, idempotencyKey: testKey('delete-new-key') }), 404, 'NOT_FOUND');
  const replay = await deleteCall();
  assert.equal(replay.status, 202);
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
  assert.deepEqual((await replay.json()).data, accepted);
  await expectError(await call('delete', first, { id, body: { ...body, expectedRevision: 2 }, idempotencyKey }), 409, 'IDEMPOTENCY_KEY_REUSED');
  const listed = await (await call('list', first)).json();
  assert.ok(!listed.data.some((entry: {id: string}) => entry.id === id));
});

test('cleanup retains dependent content and resumes by replaying the accepted command', async () => {
  await setupProjectCleanup(database());
  const project = await create(first, 'dependent');
  const id = project.id;
  const assets = database().collection<{ _id: string; ownerId: string; projectId: string }>('assets');
  await assets.insertOne({ _id: 'dependent_asset', ownerId: first.id, projectId: id });
  const body = { expectedRevision: 1, confirm: true };
  const idempotencyKey = testKey('dependent-delete');
  const [x, y] = await Promise.all([
    call('delete', first, { id, body, idempotencyKey }), call('delete', first, { id, body, idempotencyKey })
  ]);
  assert.equal(x.status, 202);
  assert.equal(y.status, 202);
  const { data } = await x.json();
  assert.deepEqual((await y.json()).data, data);
  assert.equal(await database().collection('jobs').countDocuments({ projectId: id }), 1);
  assert.equal(await database().collection('outbox').countDocuments({ projectId: id, state: 'pending' }), 1);
  assert.equal(await database().collection('drafts').countDocuments({ projectId: id }), 1);
  assert.equal(await assets.countDocuments({ projectId: id }), 1);
  await expectError(await call('read', first, { id }), 404, 'NOT_FOUND');
  assert.equal((await (await call('cleanup-status', first, { id: data.jobId })).json()).data.state, 'queued');
  await assets.deleteOne({ _id: 'dependent_asset' });
  // This test created a schemaless stand-in before the private media migration.
  assert.equal(await assets.countDocuments(), 0);
  await assets.drop();
  const replay = await call('delete', first, { id, body, idempotencyKey });
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
  assert.deepEqual((await replay.json()).data, data);
  assert.equal((await (await call('cleanup-status', first, { id: data.jobId })).json()).data.state, 'succeeded');
});

test('idea reads and writes are owner scoped and the parent mirrors only the draft revision', async () => {
  const { id } = await create(first, 'idea-config');
  const response = await call('draft-read', first, { id });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const { data: initial } = await response.json();
  assert.equal(initial.revision, 1);
  assert.equal(initial.editablePlan, null);
  assert.equal(initial.sourceStoryboardId, null);
  assert.equal(initial.ownerId, undefined);
  assert.equal(initial.config.voicePreset, 'indian-english-male');
  const config = {
    topic: '  How tides work 🌊  ', notes: '  Keep this context\n', script: '  Preserve narration\n',
    audience: 'Students', category: 'interesting_facts', targetSeconds: 60,
    voicePreset: 'indian-english-female', theme: 'dark', captionPreset: 'highlighted'
  };
  const body = { expectedRevision: 1, changes: { config } };
  await expectError(await call('draft-read', second, { id }), 404, 'NOT_FOUND');
  await expectError(await call('draft-patch', second, { id, body }), 404, 'NOT_FOUND');
  await expectError(await call('draft-patch', first, { id, body, origin: 'https://untrusted.example.test' }), 403, 'ORIGIN_NOT_ALLOWED');
  const patch = await call('draft-patch', first, { id, body });
  const { data: saved } = await patch.json();
  assert.equal(patch.status, 200);
  assert.equal(saved.revision, 2);
  assert.deepEqual(saved.config, { ...config, topic: 'How tides work 🌊' });
  assert.equal(saved.contentHash, key({ config: saved.config, editablePlan: null }));
  assert.deepEqual((await (await call('draft-read', first, { id })).json()).data, saved);
  const parent = await projects().findOne({ _id: id });
  assert.equal(parent?.revision, 1);
  assert.equal(parent?.draftRevision, 2);
  assert.equal(parent?.contentRevision.toString(), '2');
  const noOp = await call('draft-patch', first, { id, body: { ...body, expectedRevision: 2 } });
  assert.deepEqual((await noOp.json()).data, saved);
});

test('idea validation enforces allowed settings and merged Unicode limits while permitting incomplete drafts', async () => {
  const { id } = await create(first, 'idea-validation');
  const patch = (config: object, expectedRevision = 1) => call('draft-patch', first, { id, body: {expectedRevision, changes: {config}} });
  for (const config of [
    {}, { voicePreset: 'arbitrary-voice' }, { targetSeconds: 45 }, { category: 'other' }, { theme: 'clean' },
    { captionPreset: 'other' }, { audience: 'x'.repeat(201) }, { topic: '🌊'.repeat(2001) },
    { notes: '\ud800' }, { ownerId: second.id }, { script: null }
  ]) await expectError(await patch(config), 422, 'VALIDATION_FAILED');
  assert.equal((await call('draft-patch', first, { id, body: {expectedRevision: 1, changes: {editablePlan: null}} })).status, 200);
  assert.equal((await patch({ topic: '🌊'.repeat(2000), notes: 'n'.repeat(14000) })).status, 200);
  const combined = await expectError(await patch({ script: 's'.repeat(6001) }, 2), 422, 'VALIDATION_FAILED');
  assert.equal(combined.details.fieldErrors[0].path, 'config.script');
  assert.equal((await patch({ topic: '', script: '' }, 2)).status, 200);
  const { data } = await (await call('draft-read', first, { id })).json();
  assert.equal(data.config.topic, '');
  assert.equal(data.config.notes.length, 14000);
});

test('idea updates mark the existing working storyboard stale without changing its content or source', async () => {
  const { id } = await create(first, 'idea-story');
  const current = await readProjectDraft(dependencies.connection, first.id, id);
  assert.ok(current);
  const { ownerId, projectId, versionId, parentVersionId, ...editablePlan } = await fixture('water-atlas-p12');
  const input = editablePlan.input;
  const config = {
    topic: input.topic, notes: input.notes ?? '', script: input.script ?? '', audience: input.audience ?? '',
    category: input.category === 'interesting-facts' ? 'interesting_facts' as const : input.category,
    targetSeconds: input.targetSeconds, voicePreset: input.voicePreset,
    theme: input.theme === 'clean' ? 'clean_light' as const : input.theme, captionPreset: input.captionPreset
  };
  assert.equal(await replaceProjectDraft(dependencies.connection, first.id, id, 1, {
    ...current, revision: 2, config, editablePlan, contentHash: key({ config, editablePlan }),
    sourceStoryboardId: 'sbd_fixture', stale: false, validation: { valid: true, issues: [] }
  }), true);
  const patch = await call('draft-patch', first, { id, body: {expectedRevision: 2, changes: {config: {topic: 'New topic'}}} });
  assert.equal(patch.status, 200);
  const { data } = await patch.json();
  assert.deepEqual(data.editablePlan, editablePlan);
  assert.equal(data.sourceStoryboardId, 'sbd_fixture');
  assert.equal(data.stale, true);
  assert.equal(data.validation.valid, false);
  assert.equal(data.validation.issues[0].code, 'STALE_PLAN');
});

test('parallel idea saves provide revision details and a tombstone fences subsequent writes', async () => {
  await setupProjectCleanup(database());
  const { id } = await create(first, 'idea-concurrency');
  const patch = (topic: string, expectedRevision: number) =>
    call('draft-patch', first, {id, body: { expectedRevision, changes: { config: { topic } } } });
  const results = await Promise.all([patch('Tab one', 1), patch('Tab two', 1)]);
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409]);
  const error = await expectError(results.find(response => response.status === 409)!, 409, 'REVISION_CONFLICT');
  assert.deepEqual(error.details, { currentRevision: 2, reloadUrl: '/api/projects/' + id + '/draft' });
  const deleted = await call('delete', first, { id, idempotencyKey: testKey('idea-concurrency-delete'), body: {expectedRevision:1, confirm:true} });
  assert.equal(deleted.status, 202);
  await expectError(await patch('Can’t resurrect a draft', 2), 404, 'NOT_FOUND');
  await expectError(await call('draft-read', first, { id }), 404, 'NOT_FOUND');
  assert.equal(await database().collection('drafts').countDocuments({ projectId: id }), 0);
});

test('F08 migration extends cleanup validators; durable brainstorming replays, persists ordered context, and explicitly selects a saved idea', async () => {
  assert.equal((await setupIdeas(database())).state, 'completed');
  assert.equal((await setupIdeas(database())).state, 'verified');
  assert.equal((await setupProjectCleanup(database())).state, 'verified');
  const env = { VIDEOCRAFT_BRAINSTORM_MODE: 'fixture' };
  const fixtureProvider = brainstormProvider(env);
  const inputs: BrainstormInput[] = [];
  const provider: BrainstormProvider = { ...fixtureProvider, async run(input) { inputs.push(input); return fixtureProvider.run(input); } };
  const service = ideaService(dependencies.connection, first.id, config.secret, () => provider);
  const { id, conversationId } = await create(first, 'brainstorm');
  const request = { expectedDraftRevision: 1, prompt: 'Give me ideas for beginners' };
  const firstJob = await service.accept(id, request, testKey('brainstorm-job'));
  assert.equal((await service.accept(id, request, testKey('brainstorm-job'))).replayed, true);
  await assert.rejects(service.accept(id, { ...request, prompt: 'Different' }, testKey('brainstorm-job')), { code: 'IDEMPOTENCY_KEY_REUSED' });
  await assert.rejects(service.accept(id, request, testKey('brainstorm-busy')), { code: 'PROJECT_BUSY' });
  await expectError(await call('cleanup-status', second, { id: firstJob.data.jobId }), 404, 'NOT_FOUND');
  await expectError(await call('messages', second, { id, query: '?conversationId=' + conversationId }), 404, 'NOT_FOUND');
  await Promise.all([service.dispatch(firstJob.data.jobId), service.dispatch(firstJob.data.jobId)]);
  assert.equal(inputs.length, 1);
  const completed = await service.job(firstJob.data.jobId);
  assert.equal(completed?.state, 'succeeded');
  assert.equal((await readProjectDraft(dependencies.connection, first.id, id))?.config.topic, '');
  const firstPage = await service.list(id, conversationId, 1);
  assert.equal(firstPage.data[0].role, 'user');
  assert.ok(firstPage.page.nextCursor);
  const secondPage = await service.list(id, conversationId, 1, firstPage.page.nextCursor!);
  assert.equal(secondPage.data[0].role, 'assistant');
  assert.equal(secondPage.data[0].sequence, 2);
  await assert.rejects(service.list(id, conversationId, 1, firstPage.page.nextCursor! + 'x'), { code: 'INVALID_CURSOR' });
  const follow = await service.accept(id, { expectedDraftRevision: 1, prompt: 'Make the second one more interesting' }, testKey('brainstorm-follow'));
  await service.dispatch(follow.data.jobId);
  assert.equal(inputs[1].context.length, 2);
  assert.match(inputs[1].context[1].text, /2\./);
  const idea = completed!.result!.suggestions[1];
  await expectError(await call('idea-select', second, { id, body: { expectedDraftRevision: 1, jobId: firstJob.data.jobId, ideaId: idea.id } }), 404, 'NOT_FOUND');
  const selected = await call('idea-select', first, { id, body: { expectedDraftRevision: 1, jobId: firstJob.data.jobId, ideaId: idea.id } });
  assert.equal(selected.status, 200);
  assert.equal((await selected.json()).data.config.topic, idea.topic);
  await expectError(await call('idea-select', first, { id, body: { expectedDraftRevision: 1, jobId: firstJob.data.jobId, ideaId: idea.id } }), 409, 'REVISION_CONFLICT');
  assert.equal(await database().collection('stageAttempts').countDocuments({ projectId: id, state: 'succeeded' }), 2);
  assert.equal(await database().collection('outbox').countDocuments({ projectId: id, state: 'sent' }), 2);
  const removed = await call('delete', first, { id, idempotencyKey: testKey('brainstorm-delete'), body: { expectedRevision: 1, confirm: true } });
  assert.equal(removed.status, 202);
  assert.equal(await database().collection('messages').countDocuments({ projectId: id }), 0);
  await expectError(await call('cleanup-status', first, { id: firstJob.data.jobId }), 404, 'NOT_FOUND');
});

test('F08 Gemini uses bounded saved context and structured suggestions without a live request; unavailable and invalid results fail safely', async () => {
  const { id } = await create(first, 'brainstorm-mock');
  const draft = await readProjectDraft(dependencies.connection, first.id, id);
  const input: BrainstormInput = { sourceDraftRevision: 1, config: draft!.config, prompt: 'Refine the second idea', conversationId: 'conv_test',
    context: [{ role: 'assistant', text: '1. First proposal\n2. Earlier second proposal' }], model: 'gemini-3.8-flash', mode: 'live', promptVersion: 1 };
  const fixture = [{ topic: 'Plan A', hook: 'Hook A', angle: 'Angle A', takeaway: 'Takeaway A' }, { topic: 'Plan B', hook: 'Hook B', angle: 'Angle B', takeaway: 'Takeaway B' }, { topic: 'Plan C', hook: 'Hook C', angle: 'Angle C', takeaway: 'Takeaway C' }];
  const env = { VIDEOCRAFT_BRAINSTORM_MODE: 'live', VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT: '2', VIDEOCRAFT_GEMINI_FREE_TIER_CONFIRMED: '1', GEMINI_MODEL: 'gemini-3.8-flash', GEMINI_API_KEY: 'disposable-mock-key' };
  assert.throws(() => brainstormProvider({}), { code: 'AI_NOT_CONFIGURED' });
  let calls = 0;
  const provider = brainstormProvider(env, async (_url, options) => {
    calls++;
    const request = JSON.parse(String(options?.body));
    assert.equal(request.generationConfig.maxOutputTokens, 4096);
    assert.equal(request.generationConfig.candidateCount, undefined);
    assert.equal(request.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
    assert.match(request.contents[0].parts[0].text, /Earlier second proposal/);
    assert.match(request.systemInstruction.parts[0].text, /cannot verify current trends/);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ suggestions: fixture }) }] } }], usageMetadata: { totalTokenCount: 100 } });
  });
  assert.deepEqual((await provider.run(input)).suggestions, fixture);
  assert.equal(calls, 1);
  const rejected = brainstormProvider(env, async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"suggestions":[]}' }] } }] }));
  await assert.rejects(rejected.run(input));
  let failureCalls = 0;
  const failureProvider = brainstormProvider(env, async () => {
    failureCalls++;
    // HTTP status must come from the transport, not arbitrary response text.
    return Response.json({ error: { message: 'private prompt disposable-mock-key returned HTTP 429' } }, { status: 503 });
  });
  const service = ideaService(dependencies.connection, first.id, config.secret, () => failureProvider);
  const accepted = await service.accept(id, { expectedDraftRevision: 1, prompt: 'Mock failure' }, testKey('brainstorm-failure'));
  await service.dispatch(accepted.data.jobId);
  const failed = await service.job(accepted.data.jobId);
  assert.equal(failed?.error?.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.equal(failed?.error?.retryable, false);
  assert.match(failed!.error!.message, /HTTP 503 after \d+ ms.*temporarily unavailable/);
  assert.doesNotMatch(failed!.error!.message, /private prompt|disposable-mock-key|HTTP 429/);
  const attempt = await database().collection('stageAttempts').findOne({ jobId: accepted.data.jobId });
  const stage = await database().collection('jobStages').findOne({ jobId: accepted.data.jobId });
  assert.deepEqual(attempt?.error, failed!.error);
  assert.deepEqual(stage?.error, failed!.error);
  assert.equal(attempt?.state, 'outcome_unknown');
  assert.equal((await service.accept(id, { expectedDraftRevision: 1, prompt: 'Mock failure' }, testKey('brainstorm-failure'))).replayed, true);
  await service.dispatch(accepted.data.jobId);
  assert.equal(failureCalls, 1);
  assert.equal(await database().collection('stageAttempts').countDocuments({ jobId: accepted.data.jobId }), 1);
  const deletion = await call('delete', first, { id, idempotencyKey: testKey('unknown-brainstorm-delete'), body: { expectedRevision: 1, confirm: true } });
  assert.equal(deletion.status, 202);
  assert.equal(await database().collection('stageAttempts').countDocuments({ jobId: accepted.data.jobId, state: 'outcome_unknown' }), 1);
  await expectError(await call('cleanup-status', first, { id: accepted.data.jobId }), 404, 'NOT_FOUND');
});

test('F08 Groq uses the existing conversation, draft and job path, pins provider identity and shares the live budget across selections', async () => {
  const { id, conversationId } = await create(first, 'groq-brainstorm');
  const previousReservations = (await database().collection('rateLimitBuckets').findOne({ action: 'brainstorm-live-day' }))?.count ?? 0;
  const dailyLimit = String(previousReservations + 4);
  const common = { VIDEOCRAFT_BRAINSTORM_MODE: 'live', VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT: dailyLimit };
  const groqEnv = { ...common, VIDEOCRAFT_BRAINSTORM_PROVIDER: 'groq', VIDEOCRAFT_GROQ_FREE_TIER_CONFIRMED: '1', GROQ_MODEL: 'openai/gpt-oss-120b', GROQ_API_KEY: 'mock-groq-key' };
  const suggestions = ['The hidden mechanism', 'An everyday comparison', 'A character-driven explanation'].map(topic => ({ topic, hook: 'Open with a question', angle: 'Use a clear visual example', takeaway: 'Remember one concrete principle' }));
  const sent: Array<{ previousMessages: Array<{ role: string; text: string }>; currentRequest: string }> = [];
  let groqCalls = 0, geminiCalls = 0;
  const groq = brainstormProvider(groqEnv, async (url, init) => {
    groqCalls++;
    assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
    sent.push(JSON.parse(JSON.parse(String(init?.body)).messages[1].content));
    if (groqCalls === 3) return new Response('private mock-groq-key returned HTTP 429', { status: 503 });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ suggestions }) } }], usage: { prompt_tokens: 400, completion_tokens: 200, total_tokens: 600 } });
  });
  const gemini = brainstormProvider({ ...common, VIDEOCRAFT_BRAINSTORM_PROVIDER: 'gemini', VIDEOCRAFT_GEMINI_FREE_TIER_CONFIRMED: '1', GEMINI_MODEL: 'gemini-3.8-flash', GEMINI_API_KEY: 'mock-gemini-key' }, async () => { geminiCalls++; assert.fail('Provider switch must never submit a pinned Groq job'); });
  let selected = groq;
  const service = ideaService(dependencies.connection, first.id, config.secret, () => selected);
  const request = { expectedDraftRevision: 1, prompt: 'Find creative hooks for a beginner' };
  const firstJob = await service.accept(id, request, testKey('groq-first'));
  assert.equal((await service.accept(id, request, testKey('groq-first'))).replayed, true);
  await service.dispatch(firstJob.data.jobId);
  const job = await service.job(firstJob.data.jobId);
  assert.equal(job?.state, 'succeeded');
  assert.equal(job?.result?.suggestions.length, 3);
  assert.equal((await database().collection('jobs').findOne({ projectId: id, type: 'brainstorm' }))?.inputSnapshot.model, groqEnv.GROQ_MODEL);
  assert.deepEqual((await database().collection('stageAttempts').findOne({ jobId: firstJob.data.jobId }))?.usage, { inputTokens: 400, outputTokens: 200, totalTokens: 600 });
  const savedIdea = job!.result!.suggestions[1];
  const applied = await service.select(id, { expectedDraftRevision: 1, jobId: firstJob.data.jobId, ideaId: savedIdea.id });
  assert.equal(applied.config.topic, savedIdea.topic);
  const follow = await service.accept(id, { expectedDraftRevision: 2, prompt: 'Improve the second opening hook' }, testKey('groq-follow'));
  await service.dispatch(follow.data.jobId);
  assert.equal((await service.job(follow.data.jobId))?.state, 'succeeded');
  assert.equal(sent[1].currentRequest, 'Improve the second opening hook');
  assert.match(sent[1].previousMessages[1].text, /2\. An everyday comparison/);
  assert.equal((await service.list(id, conversationId, 10)).data.filter(message => message.role === 'assistant').length, 2);

  const failedInput = { expectedDraftRevision: 2, prompt: 'Another hook' };
  const failed = await service.accept(id, failedInput, testKey('groq-unknown'));
  await service.dispatch(failed.data.jobId);
  const failedJob = await service.job(failed.data.jobId);
  assert.equal(failedJob?.error?.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.match(failedJob!.error!.message, /Groq returned HTTP 503/);
  assert.doesNotMatch(failedJob!.error!.message, /mock-groq-key|private|HTTP 429/);
  assert.equal((await database().collection('stageAttempts').findOne({ jobId: failed.data.jobId }))?.state, 'outcome_unknown');
  const queued = await service.accept(id, { expectedDraftRevision: 2, prompt: 'Queued before provider switch' }, testKey('groq-queued'));
  selected = gemini;
  assert.equal((await service.accept(id, failedInput, testKey('groq-unknown'))).replayed, true);
  await service.dispatch(failed.data.jobId);
  await service.dispatch(queued.data.jobId);
  assert.equal((await service.job(queued.data.jobId))?.error?.code, 'AI_NOT_CONFIGURED');
  assert.equal(await database().collection('stageAttempts').countDocuments({ jobId: queued.data.jobId }), 0);
  await assert.rejects(service.accept(id, failedInput, testKey('groq-budget-after-switch')), { code: 'RATE_LIMITED' });
  assert.equal((await database().collection('rateLimitBuckets').findOne({ action: 'brainstorm-live-day' }))?.count, Number(dailyLimit));
  assert.equal(groqCalls, 3);
  assert.equal(geminiCalls, 0);
});

test('F08 narration labels preserve preset IDs and only correctly labeled approved samples receive owner-bound grants', async () => {
  const env = { ELEVENLABS_MODEL: 'eleven_multilingual_v2',
    ELEVENLABS_VOICE_ID_INDIAN_FEMALE: 'RG4VuwKelg1Q811mZnNm', ELEVENLABS_VOICE_ID_INDIAN_MALE: 'hT9SOhNAbuDcTvYnRDpM' };
  const audio = execFileSync(path.join(mediaBin, 'ffmpeg.exe'), ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5', '-f', 'mp3', 'pipe:1']);
  const original = { ...process.env };
  try {
    Object.assign(process.env, env);
    delete process.env.ELEVENLABS_API_KEY;
    const before = await call('voices', first);
    assert.equal(before.status, 200);
    assert.deepEqual((await before.json()).data.map(({ preset, label, accent, available }: { preset: string; label: string; accent: string; available: boolean }) =>
      ({ preset, label, accent, available })), [
      { preset: 'indian-english-male', label: 'Rohan · Indian English · male', accent: 'Indian English', available: false },
      { preset: 'indian-english-female', label: 'Meera · Indian English · female', accent: 'Indian English', available: false }
    ]);
    await assert.rejects(registerVoiceSample(database(), 'indian-english-female', audio, 'offline-test', env), { code: 'VOICE_SETUP_REQUIRED' });
    assert.equal((await setupVoiceCatalog(database())).state, 'completed');
    assert.equal((await setupVoiceCatalog(database())).state, 'verified');
    assert.equal((await setupIdeas(database())).state, 'verified');
    assert.equal((await setupProjectCleanup(database())).state, 'verified');
    await assert.rejects(registerVoiceSample(database(), 'indian-english-female', audio, 'offline-test',
      { ...env, ELEVENLABS_VOICE_ID_INDIAN_FEMALE: env.ELEVENLABS_VOICE_ID_INDIAN_MALE }), /does not match/);
    const sample = await registerVoiceSample(database(), 'indian-english-female', audio, 'offline-test', env);
    const catalog = await call('voices', first);
    assert.equal(catalog.status, 200);
    assert.equal((await catalog.json()).data.find((voice: {preset: string}) => voice.preset === 'indian-english-female').sampleAssetId, sample.sampleAssetId);
    const grant = await grantVoiceSample(dependencies.connection, first.id, sample.sampleAssetId, config.secret);
    const token = grant.url.split('/').at(-1)!;
    assert.deepEqual(await readVoiceSample(database(), first.id, token), audio);
    assert.equal(await readVoiceSample(database(), second.id, token), null);
    await database().collection('mediaGrants').updateMany({ ownerId: first.id }, { $set: { expiresAt: new Date(0) } });
    assert.equal(await readVoiceSample(database(), first.id, token), null);
    await database().collection('voiceSamples').updateOne({ preset: 'indian-english-female' },
      { $set: { accent: 'American English', label: 'Sarah · American English · female' } });
    await assert.rejects(grantVoiceSample(dependencies.connection, first.id, sample.sampleAssetId, config.secret), { code: 'NOT_FOUND' });
    assert.equal((await registerVoiceSample(database(), 'indian-english-female', audio, 'offline-test', env)).sampleAssetId, sample.sampleAssetId);
    process.env.ELEVENLABS_VOICE_ID_INDIAN_FEMALE = 'different-fixture';
    await assert.rejects(grantVoiceSample(dependencies.connection, first.id, sample.sampleAssetId, config.secret), { code: 'NOT_FOUND' });
  } finally { for (const name of [...Object.keys(env), 'ELEVENLABS_API_KEY']) { if (original[name] === undefined) delete process.env[name]; else process.env[name] = original[name]; } }
});

test('expired or disabled sessions cannot read projects or replay commands', async () => {
  const idempotencyKey = testKey('initial');
  const { id } = await create(first, 'disabled-queued-brainstorm');
  const service = ideaService(dependencies.connection, first.id, config.secret, () => brainstormProvider({ VIDEOCRAFT_BRAINSTORM_MODE: 'fixture' }));
  const queued = await service.accept(id, { expectedDraftRevision: 1, prompt: 'Pending before disabling account' }, testKey('disabled-queued'));
  // Keep the session present so the API must also check the admission row.
  await database().collection('internalAccess').updateOne({ provisionedUserId: first.id },
    { $set: { enabled: false, provisioningState: 'disabled' } });
  await expectError(await call('create', first, { body: { title: 'Example 🎬' }, idempotencyKey }), 403, 'ACCESS_DISABLED');
  await disableAccess(dependencies.connection, first.email);
  await service.dispatch(queued.data.jobId);
  assert.equal((await database().collection('jobs').findOne({ projectId: id }))?.state, 'cancelled');
  assert.equal(await database().collection('stageAttempts').countDocuments({ projectId: id }), 0);
  await database().collection('session').updateMany({ userId: second.id }, { $set: { expiresAt: new Date(0) } });
  await expectError(await call('list', second), 401, 'SESSION_EXPIRED');
});

test('F09 migration preserves F08 receipts and persists owner-scoped candidates without touching the working draft', async () => {
  const owner = await register('f09-owner@example.test');
  const outsider = await register('f09-foreign@example.test');
  const earlier = () => database().collection<MigrationRecord>('schemaMigrations').find({
    _id: { $in: ['004-idea-assistant', '005-voice-catalog-accent'] }
  }).sort({ _id: 1 }).toArray();
  const before = await earlier();
  assert.equal(before.length, 2);
  assert.equal((await setupStoryboards(database())).state, 'completed');
  assert.equal((await setupStoryboards(database())).state, 'verified');
  assert.equal((await setupPaidStoryboardSettlement(database())).state, 'completed');
  assert.equal((await setupPaidStoryboardSettlement(database())).state, 'verified');
  assert.equal((await setupIdeas(database())).state, 'verified');
  assert.deepEqual(await earlier(), before);

  const project = await create(owner, 'f09-brief', { title: 'Storyboard fixture' });
  const other = await create(owner, 'f09-other', { title: 'Other project' });
  const seed = await saveIdeaDraft(dependencies.connection, owner.id, project.id, {
    expectedRevision: project.draftRevision, changes: { config: { topic: brief.topic } }
  });
  const idea = ideaService(dependencies.connection, owner.id, config.secret, () => brainstormProvider({ VIDEOCRAFT_BRAINSTORM_MODE: 'fixture' }));
  const brainstorming = await idea.accept(project.id, { expectedDraftRevision: seed.revision, prompt: 'Follow one water droplet.' }, testKey('f09-context'));
  let calls = 0;
  const service = storyboardService(dependencies.connection, owner.id, config.secret, () => ({
    mode: 'fixture', model: 'test-water-cycle', async run(input, context) {
      calls++;
      assert.equal(input.topic, brief.topic);
      assert.ok(context.some(message => message.text === 'Follow one water droplet.'));
      return { output };
    }
  }));
  const body = { expectedDraftRevision: seed.revision };
  await assert.rejects(service.accept(project.id, body, testKey('f09-generate')), { code: 'PROJECT_BUSY' });
  await idea.dispatch(brainstorming.data.jobId);

  const [firstAccept, replayed] = await Promise.all([
    service.accept(project.id, body, testKey('f09-generate')),
    service.accept(project.id, body, testKey('f09-generate'))
  ]);
  assert.deepEqual(firstAccept.data, replayed.data);
  assert.notEqual(firstAccept.replayed, replayed.replayed);
  const { jobId } = firstAccept.data;
  await service.accept(project.id, { expectedDraftRevision: seed.revision + 1 }, testKey('f09-generate'))
    .then(() => assert.fail('changed request replayed'), error => assert.equal(error.code, 'IDEMPOTENCY_KEY_REUSED'));
  const queued = await call('cleanup-status', owner, { id: jobId });
  assert.equal((await queued.json()).data.state, 'queued');
  await expectError(await call('cleanup-status', outsider, { id: jobId }), 404, 'NOT_FOUND');

  const changed = await saveIdeaDraft(dependencies.connection, owner.id, project.id, {
    expectedRevision: seed.revision, changes: { config: { notes: '€'.repeat(15000), topic: 'A more recent Idea' } }
  });
  await Promise.all([service.dispatch(jobId), service.dispatch(jobId)]);
  assert.equal(calls, 1);
  assert.equal(await database().collection('stageAttempts').countDocuments({ jobId, state: 'succeeded' }), 1);
  const completed = await service.job(jobId);
  assert.equal(completed!.state, 'succeeded');
  assert.equal(completed!.result!.requiresApply, true);
  assert.deepEqual((await service.status(project.id)).job, completed);
  const id = completed!.result!.storyboardId;
  const read = await call('storyboard-read', owner, { id });
  const { data: saved } = await read.json();
  assert.equal(saved.sourceDraftRevision, seed.revision);
  assert.equal(saved.content.title, output.title);
  assert.equal(saved.estimatedDurationSeconds, 27);
  assert.equal(saved.mode, 'fixture');
  assert.equal((await readProjectDraft(dependencies.connection, owner.id, project.id))!.editablePlan, null);
  await expectError(await call('storyboard-read', outsider, { id }), 404, 'NOT_FOUND');
  await expectError(await call('storyboard-list', outsider, { id: project.id }), 404, 'NOT_FOUND');
  assert.equal((await (await call('storyboard-list', owner, { id: project.id, query: '?limit=1' })).json()).data[0].id, id);

  const apply = { expectedDraftRevision: changed.revision, storyboardId: id, expectedContentHash: saved.contentHash };
  await expectError(await call('storyboard-apply', owner, { id: other.id, body: apply, idempotencyKey: testKey('f09-other-apply') }), 404, 'NOT_FOUND');
  await expectError(await call('storyboard-apply', owner, { id: project.id, body: { ...apply, expectedContentHash: '0'.repeat(64) },
    idempotencyKey: testKey('f09-wrong-hash') }), 409, 'CONTENT_HASH_CHANGED');
  await expectError(await call('storyboard-apply', owner, { id: project.id, body: { ...apply, expectedDraftRevision: seed.revision },
    idempotencyKey: testKey('f09-stale-rev') }), 409, 'REVISION_CONFLICT');
  const applied = await call('storyboard-apply', owner, { id: project.id, body: apply, idempotencyKey: testKey('f09-apply') });
  assert.equal(applied.status, 200);
  const { data: snapshot } = await applied.json();
  assert.equal(snapshot.sourceStoryboardId, id);
  assert.equal(snapshot.config.topic, 'A more recent Idea');
  assert.equal(snapshot.stale, true);
  assert.equal(snapshot.editablePlan.input.topic, brief.topic);
  await saveIdeaDraft(dependencies.connection, owner.id, project.id, { expectedRevision: snapshot.revision,
    changes: { config: { topic: 'A third Idea' } } });
  const replay = await call('storyboard-apply', owner, { id: project.id, body: apply, idempotencyKey: testKey('f09-apply') });
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
  assert.deepEqual((await replay.json()).data, snapshot);
  assert.equal((await projects().findOne({ _id: project.id }))!.currentStoryboardId, id);

  const deletion = await call('delete', owner, { id: project.id, body: { confirm: true, expectedRevision: project.revision },
    idempotencyKey: testKey('f09-delete') });
  assert.equal(deletion.status, 202);
  const deletionId = (await deletion.json()).data.jobId;
  assert.equal((await (await call('cleanup-status', owner, { id: deletionId })).json()).data.state, 'succeeded');
  assert.equal(await database().collection('storyboards').countDocuments({ projectId: project.id }), 0);
  assert.equal(await database().collection('storyboardApplications').countDocuments({ projectId: project.id }), 0);
  await expectError(await call('storyboard-read', owner, { id }), 404, 'NOT_FOUND');
});

test('F10 saves only edits to an applied copy and fences concurrent changes', async () => {
  await setupIdeas(database());
  await setupStoryboards(database());
  const owner = await register('f10-owner@example.test');
  const outsider = await register('f10-foreign@example.test');
  const project = await create(owner, 'f10-brief');
  const id = project.id;
  const seed = await saveIdeaDraft(dependencies.connection, owner.id, id, {
    expectedRevision: project.draftRevision, changes: { config: brief }
  });
  const service = storyboardService(dependencies.connection, owner.id, config.secret, () => ({
    mode: 'fixture', model: 'test-water-cycle', async run() { return { output }; }
  }));
  const { data: job } = await service.accept(id, { expectedDraftRevision: seed.revision }, testKey('f10-generate'));
  await service.dispatch(job.jobId);
  const version = await service.read((await service.job(job.jobId))!.result!.storyboardId);
  const patch = (editablePlan: unknown, expectedRevision: number, user = owner) =>
    call('draft-patch', user, { id, body: { expectedRevision, changes: { editablePlan } } });
  await expectError(await patch(version.content, seed.revision), 422, 'VALIDATION_FAILED');
  const { data: applied } = await service.apply(id, {
    expectedDraftRevision: seed.revision, storyboardId: version.id, expectedContentHash: version.contentHash
  }, testKey('f10-apply'));
  const plan = structuredClone(version.content);
  const [firstScene, middle, last] = plan.scenes;
  plan.scenes = [firstScene, last, middle];
  middle.narration[0].text += ' It cools.';
  middle.composition!.tone = 'light';
  const subject = middle.visual.objects[0];
  assert.equal(subject.kind, 'semantic');
  if (subject.kind === 'semantic') subject.label = 'Cloud';
  await expectError(await patch(plan, applied.revision, outsider), 404, 'NOT_FOUND');
  for (const scenes of [[], [middle, middle], [{ ...middle, id: 'added' }]]) {
    await expectError(await patch({ ...plan, scenes }, applied.revision), 422, 'VALIDATION_FAILED');
  }
  for (const change of [{ x: -1 }, { id: 'different' }, { asset: 'sun' }]) {
    const unsafe = structuredClone(plan);
    Object.assign(unsafe.scenes[2].visual.objects[0], change);
    await expectError(await patch(unsafe, applied.revision), 422, 'VALIDATION_FAILED');
  }
  const edited = await patch(plan, applied.revision);
  assert.equal(edited.status, 200);
  const saved = (await edited.json()).data;
  assert.equal(saved.validation.valid, true);
  assert.equal(saved.contentHash, key({ config: saved.config, editablePlan: plan }));
  assert.deepEqual(saved.editablePlan, plan);
  assert.equal((await (await patch(plan, saved.revision)).json()).data.revision, saved.revision);
  await expectError(await patch(plan, applied.revision), 409, 'REVISION_CONFLICT');
  middle.narration[0].text = middle.narration[0].text.replace('moist air rises', 'warm air rises');
  const incomplete = (await (await patch(plan, saved.revision)).json()).data;
  assert.equal(incomplete.validation.valid, false);
  assert.ok(incomplete.validation.issues.some((issue: {code: string}) => issue.code === 'UNRESOLVED_CUE'));
  middle.composition!.beats[0].cue.phrase = 'warm air rises';
  const repaired = (await (await patch(plan, incomplete.revision)).json()).data;
  assert.equal(repaired.validation.valid, true);
  const shortened = (await (await patch({ ...plan, scenes: [firstScene] }, repaired.revision)).json()).data;
  assert.equal(shortened.validation.valid, false);
  assert.equal(shortened.validation.issues[0].code, 'STORYBOARD_PACING');
  const cleared = (await (await patch(null, shortened.revision)).json()).data;
  assert.equal(cleared.sourceStoryboardId, null);
  assert.equal((await service.status(id)).currentStoryboardId, null);
  assert.deepEqual(await service.read(version.id), version);
});

test('F11 pins scoped revisions and approves exact immutable snapshots', async () => {
  await setupIdeas(database());
  await setupStoryboards(database());
  await setupReviews(database());
  await setupIdeas(database());
  assert.equal((await setupReviews(database())).state, 'verified');
  const owner = await register('f11-owner@example.test');
  const outsider = await register('f11-foreign@example.test');
  const project = await create(owner, 'f11-brief');
  const id = project.id;
  const seed = await saveIdeaDraft(dependencies.connection, owner.id, id, {
    expectedRevision: project.draftRevision, changes: { config: brief }
  });
  const service = storyboardService(dependencies.connection, owner.id, config.secret, () => ({
    mode: 'fixture', model: 'test-water-cycle', async run() { return { output }; }
  }));
  const { data: job } = await service.accept(id, { expectedDraftRevision: seed.revision }, testKey('f11-generate'));
  await service.dispatch(job.jobId);
  const version = await service.read((await service.job(job.jobId))!.result!.storyboardId);
  const patch = (editablePlan: unknown, expectedRevision: number, user = owner) =>
    call('draft-patch', user, { id, body: { expectedRevision, changes: { editablePlan } } });
  const { data: applied } = await service.apply(id, {
    expectedDraftRevision: seed.revision, storyboardId: version.id, expectedContentHash: version.contentHash
  }, testKey('f11-apply'));
  const approval = { expectedDraftRevision: applied.revision, expectedContentHash: applied.contentHash, approve: true as const };
  const first = await service.approve(id, approval, testKey('approve-first'));
  assert.equal(first.data.storyboardId, version.id);
  assert.equal((await service.approve(id, approval, testKey('approve-first'))).replayed, true);
  const request = {
    expectedDraftRevision: applied.revision, source: { kind: 'storyboard' as const, id: version.id, hash: version.contentHash },
    sceneId: version.content.scenes[1].id, instruction: 'Use light tone'
  };
  await expectError(await call('storyboard-revise', outsider, { id, body: request, idempotencyKey: testKey('foreign') }), 404, 'NOT_FOUND');
  await expectError(await call('storyboard-revise', owner, { id, body: { ...request, source: { ...request.source, hash: '0'.repeat(64) } },
    idempotencyKey: testKey('hash') }), 409, 'CONTENT_HASH_CHANGED');
  const result = await service.accept(id, request, testKey('revise'));
  assert.equal((await service.accept(id, request, testKey('revise'))).replayed, true);
  await service.dispatch(result.data.jobId);
  const revised = await service.read((await service.job(result.data.jobId))!.result!.storyboardId);
  assert.deepEqual(revised.changedSceneIds, [request.sceneId]);
  assert.equal(revised.storyHash, version.storyHash);
  assert.equal(revised.parentId, version.id);
  assert.deepEqual(revised.content.scenes[0], version.content.scenes[0]);
  assert.equal(await database().collection('messages').countDocuments({ jobId: result.data.jobId }), 2);
  assert.equal((await service.status(id)).draft.revision, applied.revision);
  assert.deepEqual((await service.status(id)).revisionLog.map(item => item.role), ['user', 'assistant']);
  const ambiguous = await service.accept(id, { ...request, instruction: 'Change it' }, testKey('ambiguous'));
  await service.dispatch(ambiguous.data.jobId);
  assert.equal((await service.job(ambiguous.data.jobId))?.state, 'needs_input');
  const outside = structuredClone(version.content);
  outside.scenes[0].composition!.tone = 'light';
  assert.throws(() => validateRevision(outside, version.content, request.sceneId), /exceeded the requested scope/);
  const global = revisionFixture(version.content, { source: request.source, instruction: 'Use light tone' }, []);
  assert.deepEqual(validateRevision(global, version.content).changedSceneIds, version.content.scenes.map(scene => scene.id));
  const broken = revisionFixture(version.content, {
    source: request.source, instruction: 'Replace "moist air rises" with "warm air rises" in narration'
  }, []);
  assert.throws(() => validateRevision(broken, version.content), /cue phrases/);
  assert.equal((await service.list(id, 10)).data.length, 2);
  const next = (await service.apply(id, { expectedDraftRevision: applied.revision, storyboardId: revised.id,
    expectedContentHash: revised.contentHash }, testKey('apply-next'))).data;
  const confirm = (draft: typeof next) => ({ ...approval, expectedDraftRevision: draft.revision, expectedContentHash: draft.contentHash });
  assert.equal((await service.approve(id, confirm(next), testKey('approve-next'))).data.reason, 'visual_inheritance');
  const manual = structuredClone(revised.content);
  manual.scenes[1].narration[0].text += ' It cools.';
  const saved = (await (await patch(manual, next.revision)).json()).data;
  assert.equal((await service.status(id)).approval, null);
  await expectError(await call('storyboard-approve', owner, { id, body: confirm(next), idempotencyKey: testKey('stale') }), 409, 'REVISION_CONFLICT');
  const approved = await service.approve(id, confirm(saved), testKey('approve-manual'));
  assert.equal(approved.data.reason, 'explicit');
  assert.deepEqual((await service.read(approved.data.storyboardId)).content, manual);
  assert.deepEqual((await service.read(revised.id)).content, revised.content);
  const restored = await service.apply(id, { expectedDraftRevision: saved.revision, storyboardId: version.id,
    expectedContentHash: version.contentHash }, testKey('restore'));
  assert.deepEqual(restored.data.editablePlan, version.content);
  assert.equal((await service.status(id)).approval, null);
});

test('F09 uses one approval, rejects invalid output, and retains unknown attempts without retry', async () => {
  const pilotOwner = await register('f09-pilot@example.test');
  const project = await create(pilotOwner, 'f09-pilot', { title: 'Public pilot' });
  const draft = await saveIdeaDraft(dependencies.connection, pilotOwner.id, project.id, {
    expectedRevision: project.draftRevision, changes: { config: { topic: brief.topic } }
  });
  const requests: string[] = [];
  const provider = storyboardProvider({ ...pilotEnv, VIDEOCRAFT_STORYBOARD_PILOT_OWNER_ID: pilotOwner.id,
    VIDEOCRAFT_STORYBOARD_PILOT_PROJECT_ID: project.id }, async (_url, init) => {
    requests.push(init?.method ?? 'GET');
    return init?.method === 'POST' ? Response.json({}, { status: 503 }) : Response.json(metadata);
  });
  const service = storyboardService(dependencies.connection, pilotOwner.id, config.secret, () => provider);
  const input = { expectedDraftRevision: draft.revision };
  const key = testKey('f09-live-mocked');
  const { data } = await service.accept(project.id, input, key);
  await Promise.all([service.dispatch(data.jobId), service.dispatch(data.jobId)]);
  assert.deepEqual(requests, ['GET', 'POST']);
  const job = await service.job(data.jobId);
  assert.equal(job!.error!.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.match(job!.error!.message, /HTTP 503/);
  const state = await database().collection('stageAttempts').findOne({ jobId: data.jobId });
  assert.equal(state!.state, 'outcome_unknown');
  assert.deepEqual((await service.accept(project.id, input, key)).data, data);
  await assert.rejects(service.accept(project.id, input, testKey('f09-repeat')), { code: 'PILOT_PERMIT_USED' });
  assert.equal(await database().collection('storyboards').countDocuments({ projectId: project.id }), 0);

  const invalid = storyboardService(dependencies.connection, pilotOwner.id, config.secret, () => ({
    mode: 'fixture', model: 'invalid-model-fixture', async run() { return { output: { scenes: [] } }; }
  }));
  const failed = await invalid.accept(project.id, input, testKey('f09-invalid'));
  await invalid.dispatch(failed.data.jobId);
  const rejected = await invalid.job(failed.data.jobId);
  assert.equal(rejected!.state, 'needs_input');
  assert.equal(rejected!.error!.code, 'PROVIDER_RESPONSE_INVALID');
  assert.match(rejected!.error!.message, /Planner schema rejected/);
  const rejectedAttempt = await database().collection('stageAttempts').findOne({ jobId: failed.data.jobId });
  assert.deepEqual(rejectedAttempt!.error, rejected!.error);
  assert.equal(await database().collection('storyboards').countDocuments({ projectId: project.id }), 0);
  assert.equal((await projects().findOne({ _id: project.id }))!.activeJobId, undefined);
  const malformed = storyboardProvider(pilotEnv, async (_url, init) => init?.method === 'POST'
    ? Response.json(providerOutput('{"title":"private incomplete tool arguments"')) : Response.json(metadata));
  const diagnosticFixture = storyboardService(dependencies.connection, pilotOwner.id, config.secret, () => ({
    mode: 'fixture', model: 'diagnostic-model-fixture', run: malformed.run
  }));
  const diagnostic = await diagnosticFixture.accept(project.id, input, testKey('f09-response-diagnostic'));
  await diagnosticFixture.dispatch(diagnostic.data.jobId);
  const diagnosticJob = await diagnosticFixture.job(diagnostic.data.jobId);
  const attempt = await database().collection('stageAttempts').findOne({ jobId: diagnostic.data.jobId });
  const stage = await database().collection('jobStages').findOne({ jobId: diagnostic.data.jobId });
  assert.equal(diagnosticJob!.state, 'needs_input');
  assert.match(diagnosticJob!.error!.message, /tool arguments are not valid JSON.*Finish: tool_calls/);
  assert.doesNotMatch(diagnosticJob!.error!.message, /private incomplete/);
  assert.deepEqual(attempt!.error, diagnosticJob!.error);
  assert.deepEqual(stage!.error, diagnosticJob!.error);
  assert.deepEqual(attempt!.usage, { inputTokens: 1000, outputTokens: 600, totalTokens: 1600 });
  assert.equal(await database().collection('storyboards').countDocuments({ projectId: project.id }), 0);
  await expectError(await call('storyboard-generate', undefined, { id: project.id, body: input, idempotencyKey: key }), 401, 'UNAUTHENTICATED');
  await expectError(await call('storyboard-generate', pilotOwner, { id: project.id, body: { ...input, model: 'client-override' },
    idempotencyKey: key }), 422, 'VALIDATION_FAILED');
});

test('F09 free and paid pilots keep independent daily reservations and paid charges remain reserved after uncertainty', async () => {
  const paidOwner = await register('f09-paid@example.test');
  const project = await create(paidOwner, 'f09-paid', { title: 'Paid public evaluation' });
  const draft = await saveIdeaDraft(dependencies.connection, paidOwner.id, project.id, {
    expectedRevision: project.draftRevision, changes: { config: { topic: brief.topic } }
  });
  const model = paidModelIds[0], quote = paidRequest(model, draft.config);
  let dispatches = 0;
  function paidService(permit: string) { return storyboardService(dependencies.connection, paidOwner.id, config.secret, () => ({
    mode: 'live', model, pilot: { ownerId: paidOwner.id, projectId: project.id, permit },
    paidQuote: input => paidRequest(model, input),
    async run() {
      dispatches++;
      throw new StoryboardProviderError('PROVIDER_OUTCOME_UNKNOWN', 'The fixture timed out after dispatch.');
    }
  })); }
  const service = paidService('9b27fa49-a2f4-4d48-85d7-adc2315825fd');
  const body = { expectedDraftRevision: draft.revision }, command = testKey('f09-paid-reserve');
  const budget = () => database().collection('rateLimitBuckets').findOne({ action: 'storyboard-paid-evaluation-v1' });
  const day = new Date(Math.floor(Date.now() / 86400000) * 86400000);
  const daily = (action: string) => database().collection('rateLimitBuckets').findOne({ action, windowStart: day });
  const existingFree = await daily('storyboard-live-day');
  assert.equal(existingFree?.count, 1);
  assert.equal(await daily('storyboard-paid-day'), null);
  await assert.rejects(service.accept(project.id, body, command), { code: 'PAID_QUOTE_REQUIRED' });
  await assert.rejects(service.accept(project.id, { ...body, paidQuoteHash: '0'.repeat(64) }, command), { code: 'PAID_QUOTE_REQUIRED' });
  assert.equal(await budget(), null);
  const approved = { ...body, paidQuoteHash: quote.requestHash };
  const accepted = await service.accept(project.id, approved, command);
  assert.equal((await service.accept(project.id, approved, command)).replayed, true);
  assert.equal((await budget())?.count, quote.estimateMicros);
  await Promise.all([service.dispatch(accepted.data.jobId), service.dispatch(accepted.data.jobId)]);
  assert.equal(dispatches, 1);
  assert.equal((await service.job(accepted.data.jobId))?.error?.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.equal((await budget())?.count, quote.estimateMicros);
  await assert.rejects(service.accept(project.id, approved, testKey('f09-new-paid-key')), { code: 'PILOT_PERMIT_USED' });
  await assert.rejects(paidService('40d29c0f-56ef-40b0-8ee7-525bd7902d32').accept(project.id, approved, testKey('f09-paid-second-permit')), { code: 'RATE_LIMITED' });
  const newFree = storyboardService(dependencies.connection, paidOwner.id, config.secret, () => storyboardProvider({
    ...pilotEnv, VIDEOCRAFT_STORYBOARD_PILOT_OWNER_ID: paidOwner.id, VIDEOCRAFT_STORYBOARD_PILOT_PROJECT_ID: project.id,
    VIDEOCRAFT_STORYBOARD_PILOT_PERMIT: '30d29c0f-56ef-40b0-8ee7-525bd7902d31'
  }, async () => assert.fail('a denied free request reached the provider')));
  await assert.rejects(newFree.accept(project.id, body, testKey('f09-free-slot-still-used')), { code: 'RATE_LIMITED' });
  assert.equal((await daily('storyboard-paid-day'))?.count, 1);
  assert.deepEqual(await daily('storyboard-live-day'), existingFree);
  assert.equal((await budget())?.count, quote.estimateMicros);
  const client = dependencies.connection.client;
  await assert.rejects(inTransaction(client, session =>
    reservePaidStoryboard(database(), session, 100_001 - quote.estimateMicros)), { code: 'PAID_BUDGET_EXHAUSTED' });
});

test('F09 development daily limits are explicit and fail closed outside local development', () => {
  const local = { NODE_ENV: 'development', VIDEOCRAFT_STORYBOARD_FREE_DAILY_LIMIT: '5', VIDEOCRAFT_STORYBOARD_PAID_DAILY_LIMIT: '5' };
  for (const kind of ['free', 'paid'] as const) {
    assert.equal(storyboardDailyLimit(kind, local), 5);
    for (const NODE_ENV of ['production', 'test', 'staging', undefined])
      assert.equal(storyboardDailyLimit(kind, { ...local, NODE_ENV }), 1);
    for (const value of [undefined, '', '0', '6', '5.0', 'invalid'])
      assert.equal(storyboardDailyLimit(kind, { ...local, [kind === 'free' ? 'VIDEOCRAFT_STORYBOARD_FREE_DAILY_LIMIT' : 'VIDEOCRAFT_STORYBOARD_PAID_DAILY_LIMIT']: value }), 1);
  }
});

test('F09 development admits up to five per daily bucket without changing existing reservations or the paid cap', async () => {
  const local = { NODE_ENV: 'development', VIDEOCRAFT_STORYBOARD_FREE_DAILY_LIMIT: '5', VIDEOCRAFT_STORYBOARD_PAID_DAILY_LIMIT: '5' };
  const saved = Object.entries(local).map(([name]) => [name, process.env[name]] as const);
  Object.assign(process.env, local);
  try {
    const day = new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000);
    const buckets = database().collection('rateLimitBuckets');
    const daily = (kind: 'paid' | 'live') => buckets.findOne({ action: `storyboard-${kind}-day`, windowStart: day });
    const budget = () => buckets.findOne({ action: 'storyboard-paid-evaluation-v1' });
    const original = { paid: await daily('paid'), live: await daily('live') };
    assert.equal(original.paid?.count, 1);
    assert.equal(original.live?.count, 1);
    const model = paidModelIds[0], realQuote = paidRequest(model, brief);
    let reserved = (await budget())!.count;
    for (const kind of ['paid', 'live'] as const) {
      for (let number = 2; number <= 6; number++) {
        const owner = await register(`f09-${kind}-limit-${number}@example.test`);
        const project = await create(owner, `f09-${kind}-limit-${number}`);
        const draft = await saveIdeaDraft(dependencies.connection, owner.id, project.id, {
          expectedRevision: project.draftRevision, changes: { config: { topic: brief.topic } }
        });
        // Use the Terra quote for the second slot. Small mock quotes expose the daily boundary independently of the spend cap.
        const quote = kind === 'paid' ? { ...realQuote, estimateMicros: number === 2 ? realQuote.estimateMicros : 1 } : undefined;
        const service = storyboardService(dependencies.connection, owner.id, config.secret, () => ({
          mode: 'live', model, pilot: { ownerId: owner.id, projectId: project.id, permit: testKey(`f09-${kind}-permit-${number}`) },
          ...(quote ? { paidQuote: () => quote } : {}), async run() { return { output }; }
        }));
        const input = { expectedDraftRevision: draft.revision, ...(quote ? { paidQuoteHash: quote.requestHash } : {}) };
        const accept = () => service.accept(project.id, input, testKey(`f09-${kind}-limit-${number}`));
        if (number === 6) await assert.rejects(accept(), { code: 'RATE_LIMITED' });
        else {
          const { data } = await accept();
          assert.equal((await accept()).replayed, true);
          await service.dispatch(data.jobId);
          assert.equal((await service.job(data.jobId))?.state, 'succeeded');
          reserved += quote?.estimateMicros ?? 0;
        }
        assert.equal((await daily(kind))?.count, Math.min(number, 5));
        assert.equal((await daily(kind))?._id, original[kind]?._id);
        assert.equal((await budget())?.count, reserved);
      }
    }
    const client = dependencies.connection.client;
    await assert.rejects(inTransaction(client, session =>
      reservePaidStoryboard(database(), session, realQuote.estimateMicros)), { code: 'PAID_BUDGET_EXHAUSTED' });
    await inTransaction(client, session => reservePaidStoryboard(database(), session, 100_000 - reserved));
    assert.equal((await budget())?.count, 100_000);
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
test('F12 verifies immutable storage and authorizes each private range', async () => {
  const db = database();
  await setupIdeas(db);
  await setupMedia(db);
  assert.equal((await setupMedia(db)).state, 'verified');
  await setupIdeas(db);
  const owner = await register('media@example.test');
  const stranger = await register('media-other@example.test');
  const project = await create(owner, 'private-media');
  const manifest = { _id: 'asset_demo', ownerId: owner.id, projectId: project.id, versionId: 'v1',
    originJobId: 'job1', originAttemptId: 'attempt1', kind: 'audio' as const,
    producerFingerprint: key('demo'), metadata: { rightsConfigurationVersion: 'fixture' } };
  const data = Buffer.from('abcdef');
  let writes = 0;
  const store = { async put() { writes++; throw Error('uncertain'); }, async read() { return data; } };
  const upload = () => uploadAsset(dependencies.connection, store, manifest, data);
  await assert.rejects(upload(), /uncertain/);
  await assert.rejects(upload());
  assert.equal(writes, 1);
  const access = (user: Owner, purpose = 'preview') => call('voice-grant', user, { id: manifest._id, body: { purpose } });
  assert.equal((await access(owner)).status, 404);
  const recover = () => recoverAsset(dependencies.connection, store, manifest);
  data[0] = 0;
  await assert.rejects(recover(), /integrity/);
  data[0] = 97;
  const asset = await recover();
  assert.equal((await access(stranger)).status, 404);
  assert.equal((await access(owner, 'download')).status, 404);
  const response = await access(owner);
  assert.equal(response.status, 200);
  const { data: grant } = await response.json();
  const token = grant.url.split('/').pop();
  assert.equal(await authorizeAsset(db, stranger.id, token), null);
  const info = { size: data.length, customMetadata: { sha256: asset.sha256 }, httpMetadata: { contentType: asset.contentType } };
  const env = { APP_ORIGIN: origin, MEDIA_GATEWAY_SECRET: config.secret, MEDIA: {
    async head() { return info; },
    async get(path: string, { range }: { range: { offset: number; length: number } }) {
      assert.equal(path, asset.objectKey);
      return { ...info, body: new Response(data.subarray(range.offset, range.offset + range.length)).body! };
    }
  } };
  const play = (range = 'bytes=1-3', method = 'GET') => deliver(new Request(origin + grant.url, {
    method, headers: { cookie: owner.cookie, range }
  }), env, async (url, init) => {
    const request = new Request(url, init);
    const replay = request.clone();
    const result = await authorizeMedia(request, deps, config.secret);
    assert.equal((await authorizeMedia(replay, deps, config.secret)).status, 404);
    return result;
  });
  const partial = await play();
  assert.equal(partial.status, 206);
  assert.equal(await partial.text(), 'bcd');
  assert.equal((await play('bytes=-2', 'HEAD')).headers.get('content-range'), 'bytes 4-5/6');
  assert.equal((await play('bytes=0-1,2-3')).status, 416);
  const video = await uploadAsset(dependencies.connection, { ...store, async put() {} }, {
    ...manifest, _id: 'asset_video', kind: 'video', originVideoId: 'video1'
  }, data);
  const download = () => call('voice-grant', owner, { id: video._id, body: { purpose: 'download' } });
  assert.equal((await download()).status, 404);
  await db.collection<{ _id: string; [key: string]: unknown }>('videos').insertOne({
    _id: 'video1', ownerId: owner.id, projectId: project.id, outputHash: video.sha256, outputAssetId: video._id,
    state: 'ready_for_review', renderSpecHash: key('spec'), qa: { passed: true }
  });
  const result = await download();
  assert.equal(result.status, 200);
  const downloadToken = (await result.json()).data.url.split('/').pop();
  assert.equal((await authorizeAsset(db, owner.id, downloadToken))?.disposition, 'attachment');
  await db.collection('mediaGrants').updateOne({ assetId: video._id }, { $set: { revokedAt: new Date() } });
  assert.equal(await authorizeAsset(db, owner.id, downloadToken), null);
  await projects().updateOne({ _id: project.id }, { $set: { deletedAt: new Date() } });
  assert.equal((await play()).status, 404);
});

test('F12 R2 adapter uses conditional writes and verifies readback independently', async () => {
  const data = Buffer.from('fixture');
  const ref = { objectKey: 'owners/a/projects/b/versions/c/attempts/d/e.mp3', bytes: data.length,
    sha256: (await import('../../src/pipeline/hash.ts')).hash(data), contentType: 'audio/mpeg' };
  const env = { R2_ACCOUNT_ID: 'a'.repeat(32), R2_BUCKET: 'fixture', R2_ACCESS_KEY_ID: 'b'.repeat(32),
    R2_SECRET_ACCESS_KEY: 'disposable' };
  assert.throws(() => r2Store(env));
  const store = r2Store({ ...env, R2_ENABLED: 'true' }, async (url, options) => {
    assert.equal(String(url), 'https://' + env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com/fixture/' + ref.objectKey);
    const headers = new Headers(options?.headers);
    assert.match(headers.get('authorization')!, /^AWS4-HMAC-SHA256 /);
    if (options?.method === 'PUT') {
      assert.equal(headers.get('if-none-match'), '*');
      return new Response(null, { status: 412 });
    }
    return new Response(data, { headers: { 'Content-Length': String(data.length), 'Content-Type': ref.contentType,
      'x-amz-meta-sha256': ref.sha256 } });
  });
  await store.put(ref, data);
  assert.deepEqual(await store.read(ref), data);
  data[0] = 0;
  await assert.rejects(store.read(ref), /integrity/);
  await assert.rejects(store.read({ ...ref, objectKey: '../unsafe' }));
});
