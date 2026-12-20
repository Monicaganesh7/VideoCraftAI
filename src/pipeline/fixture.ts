import { readFile } from 'node:fs/promises';
import { approvalSchema, digest, id } from '../contracts/common.ts';
import { draftSchema, planSchema, type StoryboardPlan } from '../contracts/plan.ts';
import { manifestSchema, type RunManifest } from '../contracts/manifest.ts';
import { canonical, key, hash } from './hash.ts';
import { withRun, type ArtifactStore } from '../storage/local.ts';

const fixtures = ['api-flow', 'water-cycle', 'small-habits', 'first-page', 'water-atlas', 'api-exchange', 'water-atlas-p12', 'api-exchange-p12','api-premium','habit-premium'];
export async function fixture(name: string) {
  if (!fixtures.includes(name)) throw new Error('Unknown fixture. Choose ' + fixtures.join(', '));
  const data = await readFile(new URL('../../fixtures/' + name + '.json', import.meta.url), 'utf8');
  return resolveDraft(JSON.parse(data), name);
}
export function resolveDraft(input: unknown, projectId: string) {
  const draft = draftSchema.parse(input);
  const versionId = 'v-' + key(draft).slice(0, 40);
  return planSchema.parse({ ...draft, ownerId: 'local', projectId, versionId, parentVersionId: null });
}
function review(p: StoryboardPlan, planHash: string, mode: RunManifest['config']['mode']) {
  const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const heading = mode === 'fixture' ? 'Fixture storyboard' : mode === 'groq' ? 'Groq storyboard' : 'Gemini storyboard';
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>' + heading + '</title>' +
    '<h1>' + escape(p.title) + '</h1><p>' + heading + ' · Estimated timing only</p><p>' + escape(p.objective) + '</p>' +
    p.scenes.map(s => '<section><h2>' + escape(s.purpose) + '</h2><p>' + s.estimatedSeconds + ' seconds (estimate)</p><p>' +
      s.narration.map(b => escape(b.text)).join(' ') + '</p></section>').join('') +
    '<h2>Resolved plan for approval</h2><pre>' + escape(JSON.stringify(p, null, 2)) + '</pre><p>Plan SHA-256: ' + planHash + '</p></html>\n';
}
const json = (v: unknown) => canonical(v) + '\n';
export async function checked(store: ArtifactStore, scope: string[]) {
  const m = manifestSchema.parse(JSON.parse((await store.read('manifest.json')).toString()));
  if ([m.ownerId, m.projectId, m.versionId].join('/') !== scope.join('/')) throw new Error('Manifest identity mismatch');
  for (const ref of m.artifacts) if (await store.hash(ref.path) !== ref.hash) throw new Error('Artifact integrity check failed');
  const p = planSchema.parse(JSON.parse((await store.read('plan.json')).toString()));
  const { ownerId, projectId, versionId, parentVersionId, ...draft } = p;
  const draftHash = key(draft);
  const sourceMatches = m.config.mode === 'fixture'
    ? m.config.fixture === projectId && m.config.fixtureHash === draftHash
    : m.config.draftHash === draftHash;
  if (ownerId !== m.ownerId || projectId !== m.projectId || versionId !== m.versionId || parentVersionId !== null ||
    !sourceMatches || versionId !== 'v-' + draftHash.slice(0, 40) ||
    canonical(p.scenes.map(s => s.id)) !== canonical(m.scenes.map(s => s.sceneId))) throw new Error('Storyboard checkpoint mismatch');
  const planHash = key(p);
  if (m.artifacts.some(a => a.dependencyKey !== planHash)) throw new Error('Stale dependency key');
  if (m.state === 'approved') {
    const a = approvalSchema.parse(JSON.parse((await store.read('approval.json')).toString()));
    if (a.planHash !== planHash || a.versionId !== versionId) throw new Error('Stale approval');
  }
  return { m, planHash };
}
export async function planFixture(root: string, name: string) {
  const start = new Date().toISOString();
  const p = await fixture(name);
  const { ownerId, projectId, versionId, parentVersionId, ...draft } = p;
  return savePlan(root, p, { mode: 'fixture', fixture: name, fixtureHash: key(draft), node: process.version }, start);
}
export async function savePlan(root: string, p: StoryboardPlan, config: RunManifest['config'], start: string,
  extra: Record<string, string> = {}, attempts = 1) {
  const { ownerId, projectId, versionId } = p;
  const scope = [ownerId, projectId, versionId];
  const planHash = key(p);
  return withRun(root, scope, async store => {
    if (!await store.exists('manifest.json')) {
      const artifacts = [];
      for (const [path, data] of Object.entries({ 'plan.json': json(p), 'plan-review.html': review(p, planHash, config.mode), ...extra })) {
        await store.write(path, data);
        artifacts.push({ path, hash: hash(data), dependencyKey: planHash });
      }
      const m: RunManifest = {
        schemaVersion: 1, runId: versionId, ownerId, projectId, versionId, state: 'awaiting-approval',
        stages: {
          plan: { status: 'succeeded', attempts, startedAt: start, finishedAt: new Date().toISOString() },
          approve: { status: 'pending', attempts: 0, startedAt: null, finishedAt: null }
        },
        scenes: p.scenes.map(s => ({ sceneId: s.id, planStatus: 'validated', speechStatus: 'pending' })),
        artifacts, errors: [], config
      };
      await store.write('manifest.json', json(manifestSchema.parse(m)));
    }
    const saved = await checked(store, scope);
    return { run: scope.join('/'), planHash: saved.planHash, state: saved.m.state };
  });
}
export async function approve(root: string, run: string, reviewed: string, actor = 'local') {
  const scope = run.split('/');
  if (scope.length !== 3 || scope[0] !== 'local') throw new Error('Invalid local run');
  digest.parse(reviewed); id.parse(actor);
  return withRun(root, scope, async store => {
    const { m, planHash } = await checked(store, scope);
    if (planHash !== reviewed) throw new Error('Reviewed hash differs from stored plan');
    if (m.state === 'approved') return { run, planHash, state: m.state };
    if (m.state !== 'awaiting-approval') throw new Error('Run is not awaiting approval');
    // An interrupted manifest update may already have written the immutable approval.
    const a = approvalSchema.parse(await store.exists('approval.json') ?
      JSON.parse((await store.read('approval.json')).toString()) :
      { schemaVersion: 1, actor, timestamp: new Date().toISOString(), versionId: m.versionId, planHash });
    if (a.actor !== actor || a.versionId !== m.versionId || a.planHash !== reviewed) throw new Error('Conflicting approval');
    const data = json(a);
    await store.write('approval.json', data);
    m.state = 'approved';
    m.stages.approve = { status: 'succeeded', attempts: 1, startedAt: a.timestamp, finishedAt: a.timestamp };
    m.artifacts.push({ path: 'approval.json', hash: hash(data), dependencyKey: planHash });
    await store.write('manifest.json', json(manifestSchema.parse(m)));
    return { run, planHash, state: m.state };
  });
}
