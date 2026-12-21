import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Long } from 'mongodb';
import { issueInvitation, newInvitation, disableAccess } from '../../src/auth/admission.ts';
import { createAuth } from '../../src/auth/engine.ts';
import { handleSession, type AuthDependencies } from '../../src/auth/http.ts';
import { setupAuth } from '../../src/auth/setup.ts';
import { createDatabaseConnection } from '../../src/db/client.ts';
import { preferenceRepository, readProjectDraft, replaceProjectDraft } from '../../src/db/repositories.ts';
import type { CommandRecord, ProjectRecord } from '../../src/db/records.ts';
import { key } from '../../src/pipeline/hash.ts';
import { fixture } from '../../src/pipeline/fixture.ts';
import { encodeProjectCursor } from '../../src/projects/cursor.ts';
import { handleProject } from '../../src/projects/http.ts';
import { setupProjectCleanup } from '../../src/projects/setup.ts';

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
  'draft-read': 'GET', 'draft-patch': 'PATCH'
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
  await expectError(await call('draft-patch', first, { id, body: {expectedRevision: 1, changes: {editablePlan: null}} }),
    422, 'VALIDATION_FAILED');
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

test('expired or disabled sessions cannot read projects or replay commands', async () => {
  const idempotencyKey = testKey('initial');
  // Keep the session present so the API must also check the admission row.
  await database().collection('internalAccess').updateOne({ provisionedUserId: first.id },
    { $set: { enabled: false, provisioningState: 'disabled' } });
  await expectError(await call('create', first, { body: { title: 'Example 🎬' }, idempotencyKey }), 403, 'ACCESS_DISABLED');
  await disableAccess(dependencies.connection, first.email);
  await database().collection('session').updateMany({ userId: second.id }, { $set: { expiresAt: new Date(0) } });
  await expectError(await call('list', second), 401, 'SESSION_EXPIRED');
});
