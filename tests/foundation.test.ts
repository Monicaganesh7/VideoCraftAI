import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fixture, planFixture, approve } from '../src/pipeline/fixture.ts';
import { canonical, key } from '../src/pipeline/hash.ts';
import { draftSchema, planSchema } from '../src/contracts/plan.ts';
import { manifestSchema } from '../src/contracts/manifest.ts';
import { speechSchema, timelineSchema, renderSchema } from '../src/contracts/media.ts';
import { configuration } from '../src/config/environment.ts';
import { withRun } from '../src/storage/local.ts';

async function temp(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'videocraft-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
test('all four editorial fixtures validate with application-owned identity', async () => {
  for (const name of ['api-flow', 'water-cycle', 'small-habits', 'first-page']) {
    const p = await fixture(name);
    assert.equal(p.ownerId, 'local');
    assert.equal(planSchema.safeParse(p).success, true);
    assert.equal(draftSchema.safeParse(p).success, false);
  }
});
test('unsupported versions, category, duplicate IDs, missing source and broken arrow fail', async () => {
  const p = await fixture('api-flow');
  const scene = p.scenes[0];
  for (const invalid of [{ ...p, schemaVersion: 2 }, { ...p, input: { ...p.input, category: 'news' } },
  { ...p, scenes: [scene, scene] }, { ...p, scenes: [{ ...scene, sourceRefs: ['unknown'] }] },
  { ...p, scenes: [{ ...scene, visual: { ...scene.visual, objects: [{ kind: 'arrow', id: 'link', from: 'x', to: 'y' }] } }] }])
    assert.equal(planSchema.safeParse(invalid).success, false);
});
test('exact repeated phrase needs a valid explicit occurrence and target', async () => {
  const p = await fixture('first-page');
  const scene = p.scenes[1];
  const event = scene.events[0];
  for (const occurrence of [1, 2, 3, undefined]) {
    const withCue = { ...scene, events: [{ ...event, cue: { ...event.cue, phrase: 'dot', occurrence } }] };
    assert.equal(planSchema.safeParse({ ...p, scenes: [withCue] }).success, occurrence === 1 || occurrence === 2);
  }
  assert.equal(planSchema.safeParse({ ...p, scenes: [{ ...scene, events: [{ ...event, targetId: 'absent' }] }] }).success, false);
});
test('vector objects reject executable fields and out-of-range geometry', async () => {
  const p = await fixture('water-cycle');
  const s = p.scenes.at(-1)!;
  for (const extra of [{ cx: Infinity }, { cy: -1 }, { onload: 'untrusted' }, { kind: 'foreignObject' }]) {
    const visual = { ...s.visual, objects: [{ ...s.visual.objects[0], ...extra }] };
    assert.equal(planSchema.safeParse({ ...p, scenes: [{ ...s, visual }] }).success, false);
  }
});
test('canonical hashes preserve array order and ignore object key order', () => {
  assert.equal(key({ b: [2, 1], a: 0 }), key({ a: 0, b: [2, 1] }));
  assert.notEqual(key([1, 2]), key([2, 1]));
  assert.throws(() => canonical({ value: Infinity }));
});
test('fixture configuration defaults safely and rejects live mode', () => {
  assert.equal(configuration({}).mode, 'fixture');
  assert.throws(() => configuration({ VIDEOCRAFT_MODE: 'live' }), /fixture/);
});
test('derived media contracts validate references, timing and versions without generating media', () => {
  const h = key('test');
  const audio = { path: 'audio/intro.mp3', hash: h, dependencyKey: h };
  const speech = {
    schemaVersion: 1, sceneId: 'intro', inputHash: h, voiceId: 'fixture', modelId: 'fixture',
    settings: { stability: 0.5, similarityBoost: 0.5 }, audio, decodedSeconds: 1
  };
  assert.ok(speechSchema.safeParse(speech).success);
  assert.ok(!speechSchema.safeParse({ ...speech, originalAlignment: [{ text: 'a', start: 1, end: 2 }] }).success);
  const scene = { sceneId: 'intro', startFrame: 0, endFrame: 30, audio, words: [], captions: [], events: [] };
  const timeline = {
    schemaVersion: 1, planHash: h, fps: 30, width: 1080, height: 1920, totalFrames: 30, scenes: [scene],
    compilerVersion: 'fixture', fontVersion: 'fixture', componentVersion: 'fixture'
  };
  assert.ok(timelineSchema.safeParse(timeline).success);
  assert.ok(!timelineSchema.safeParse({ ...timeline, scenes: [{ ...scene, startFrame: 1 }] }).success);
  const settings = { videoCodec: 'h264', audioCodec: 'aac', fps: 30, width: 1080, height: 1920 };
  const render = {
    schemaVersion: 1, timelineHash: h, dependencyHash: h, mp4: { ...audio, path: 'output.mp4' }, settings,
    mediaProbe: { ...settings, durationSeconds: 1 }, validationReport: { passed: true, issues: [] }
  };
  assert.ok(renderSchema.safeParse(render).success);
  assert.ok(!renderSchema.safeParse({ ...render, schemaVersion: 2 }).success);
});
test('store serializes writers, rejects traversal and preserves immutable bytes', async t => {
  const root = await temp(t);
  const scope = ['local', 'example', 'version'];
  await assert.rejects(withRun(root, ['..', 'sample', 'v'], async () => { }));
  await withRun(root, scope, async store => {
    await assert.rejects(withRun(root, scope, async () => { }), /locked/);
    for (const name of ['../x', 'C:/evil', '..\\x', 'audio/con.mp3', 'manifest.json:extra'])
      await assert.rejects(store.write(name, 'x'));
    await store.write('plan.json', 'one');
    await store.write('plan.json', 'one');
    await assert.rejects(store.write('plan.json', 'two'), /Immutable/);
    assert.equal((await store.read('plan.json')).toString(), 'one');
    await assert.rejects(store.deleteTemporary('plan.json'));
  });
  assert.deepEqual(await fs.readdir(path.join(root, ...scope)), ['plan.json']);
});
test('store refuses a linked project directory', async t => {
  const root = await temp(t);
  await fs.mkdir(path.join(root, 'local')); await fs.mkdir(path.join(root, 'elsewhere'));
  await fs.symlink(path.join(root, 'elsewhere'), path.join(root, 'local', 'alias'), 'junction');
  await assert.rejects(withRun(root, ['local', 'alias', 'v'], async () => { }), /Unsafe/);
  assert.deepEqual(await fs.readdir(path.join(root, 'elsewhere')), []);
});
test('manifest identity and damaged content are verified before reuse or approval', async t => {
  const root = await temp(t);
  const r = await planFixture(root, 'api-flow');
  const dir = path.join(root, r.run);
  const manifestFile = path.join(dir, 'manifest.json');
  const m = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
  assert.equal(manifestSchema.parse(m).scenes.length, 2);
  assert.ok(!manifestSchema.safeParse({ ...m, state: 'approved' }).success);
  await fs.writeFile(manifestFile, JSON.stringify({ ...m, ownerId: 'someone' }));
  await assert.rejects(planFixture(root, 'api-flow'), /identity/);
  await fs.writeFile(manifestFile, JSON.stringify(m));
  await fs.appendFile(path.join(dir, 'plan.json'), ' ');
  await assert.rejects(approve(root, r.run, r.planHash), /integrity/);
  await assert.rejects(planFixture(root, 'api-flow'), /integrity/);
});
test('approval requires reviewed hash and repeated commands retain evidence', async t => {
  const root = await temp(t);
  const r = await planFixture(root, 'first-page');
  await assert.rejects(approve(root, r.run, key('another plan')), /differs/);
  const file = path.join(root, r.run, 'approval.json');
  await assert.rejects(fs.access(file));
  await approve(root, r.run, r.planHash, 'reviewer');
  const before = await fs.readFile(file, 'utf8');
  assert.equal(JSON.parse(before).actor, 'reviewer');
  assert.equal((await planFixture(root, 'first-page')).state, 'approved');
  await approve(root, r.run, r.planHash, 'reviewer');
  assert.equal(await fs.readFile(file, 'utf8'), before);
});
test('CLI produces identical plan and review bytes in independent roots', async t => {
  const a = await temp(t), b = await temp(t);
  function execute(root: string) {
    const child = spawnSync(process.execPath, ['src/cli/main.ts', 'plan', '--fixture', 'water-cycle'], {
      env: { ...process.env, VIDEOCRAFT_MODE: 'fixture', VIDEOCRAFT_RUNS_DIR: root }, encoding: 'utf8'
    });
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout);
  }
  const first = execute(a);
  assert.deepEqual(first, execute(b));
  for (const name of ['plan.json', 'plan-review.html'])
    assert.deepEqual(await fs.readFile(path.join(a, first.run, name)), await fs.readFile(path.join(b, first.run, name)));
  const file = path.join(a, first.run, 'manifest.json');
  const before = await fs.readFile(file);
  assert.deepEqual(execute(a), first);
  assert.deepEqual(await fs.readFile(file), before);
  const approveArgs = ['src/cli/main.ts', 'approve', '--run', first.run, '--plan-hash'];
  const options = { env: { ...process.env, VIDEOCRAFT_MODE: 'fixture', VIDEOCRAFT_RUNS_DIR: a }, encoding: 'utf8' as const };
  const stale = spawnSync(process.execPath, [...approveArgs, key('stale')], options);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /Reviewed hash differs/);
  const approved = spawnSync(process.execPath, [...approveArgs, first.planHash, '--actor', 'test-reviewer'], options);
  assert.equal(approved.status, 0, approved.stderr);
  assert.equal(JSON.parse(approved.stdout).state, 'approved');
});
