import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { planSchema } from '../src/contracts/plan.ts';
import { approve, fixture } from '../src/pipeline/fixture.ts';
import { planGemini } from '../src/pipeline/gemini.ts';
import { compileSynthetic } from '../src/timing/synthetic.ts';
import { geminiProvider, geminiTimeoutMs } from '../src/providers/gemini.ts';

const env = { GEMINI_API_KEY: 'mock-key', GEMINI_MODEL: 'gemini-3.8-flash' };
const unavailable: typeof fetch = async () => assert.fail('Unexpected network call');

async function temp(t: TestContext) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'videocraft-gemini-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function mockStoryboard() {
  const plan = await fixture('water-atlas-p12');
  return {
    title: 'Mock response for transport verification', objective: plan.objective,
    scenes: plan.scenes.map(({ pronunciation, events, sourceRefs, ...scene }) => ({ ...scene, estimatedSeconds: 9 }))
  };
}

const envelope = (draft: object) => JSON.stringify({
  modelVersion: env.GEMINI_MODEL,
  candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'not part of the plan' }, { text: JSON.stringify(draft) }] } }],
  usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 500, totalTokenCount: 1400 }
});

function mockProvider(responses: Array<string | Error>) {
  const prompts: string[] = [];
  let modelChecks = 0;
  const fetcher: typeof fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.8-flash/);
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), env.GEMINI_API_KEY);
    if (init?.method === 'GET') {
      modelChecks++;
      return Response.json({ name: 'models/' + env.GEMINI_MODEL, supportedGenerationMethods: ['generateContent'] });
    }
    const body = JSON.parse(String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.candidateCount, 1);
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
    const shapes = body.generationConfig.responseJsonSchema.properties.scenes.items.properties.visual.properties.objects.items;
    assert.ok(shapes.properties.geometry);
    assert.ok(shapes.properties.asset.enum.includes('solar-panel'));
    assert.ok(shapes.properties.kind.enum.includes('connector'));
    assert.ok(body.generationConfig.responseJsonSchema.properties.scenes.items.properties.composition.properties.arrangement.enum.includes('journey'));
    assert.ok(shapes.properties.fillToken);
    assert.equal(shapes.properties.points, undefined);
    assert.equal(shapes.properties.cx, undefined);
    assert.equal(shapes.properties.geometry.maxItems, undefined);
    assert.equal(body.tools, undefined);
    const reply = responses[prompts.length];
    prompts.push(body.contents[0].parts[0].text);
    if (reply instanceof Error) throw reply;
    assert.equal(typeof reply, 'string', 'Generation budget exceeded');
    return new Response(reply);
  };
  return { fetcher, prompts, modelChecks: () => modelChecks };
}

test('Gemini saves original response, usage and preview props, and replays offline through the approval workflow', async t => {
  const root = await temp(t);
  const draft = await mockStoryboard();
  const raw = envelope(draft);
  const mock = mockProvider([raw]);
  const run = await planGemini(root, true, env, mock.fetcher);
  assert.equal(run.state, 'awaiting-approval');
  assert.equal(run.providerCalls, 1);
  assert.equal(run.modelChecks, 1);
  assert.equal(mock.modelChecks(), 1);
  assert.match(mock.prompts[0], /How does a solar panel convert sunlight into electricity\?/);
  const planPath = path.join(root, run.run, 'plan.json');
  const plan = planSchema.parse(JSON.parse(await fs.readFile(planPath, 'utf8')));
  const props = JSON.parse(await fs.readFile(run.studioProps, 'utf8'));
  assert.deepEqual(props.plan, plan);
  assert.deepEqual(plan.scenes.map(({ pronunciation, events, sourceRefs, ...scene }) => scene), draft.scenes);
  assert.equal(compileSynthetic(plan).totalFrames, 810);
  assert.equal(await fs.readFile(path.join(root, run.run, 'gemini-response-1.json'), 'utf8'), raw);
  assert.deepEqual(run.attempts[0].usage, { promptTokenCount: 900, candidatesTokenCount: 500, totalTokenCount: 1400 });
  await assert.rejects(fs.access(path.join(root, run.run, 'approval.json')), { code: 'ENOENT' });
  const replay = await planGemini(root, false, {}, unavailable);
  assert.equal(replay.providerCalls, 0);
  assert.equal(replay.planHash, run.planHash);
  assert.equal((await approve(root, run.run, run.planHash, 'test-operator')).state, 'approved');
});

test('Gemini sends at most one corrective request after invalid content', async t => {
  const root = await temp(t);
  const draft = await mockStoryboard();
  const broken = structuredClone(draft);
  broken.scenes[0].composition!.beats[0].targetId = 'missing';
  const mock = mockProvider([envelope(broken), envelope(draft)]);
  const run = await planGemini(root, true, env, mock.fetcher);
  assert.equal(run.providerCalls, 2);
  assert.equal(run.acceptedAttempt, 2);
  assert.match(mock.prompts[1], /Unknown motion target/);
  assert.equal(await fs.readFile(path.join(root, run.run, 'gemini-response-1.json'), 'utf8'), envelope(broken));
  const secondRoot = await temp(t);
  const failures = mockProvider([envelope(broken), envelope(broken)]);
  await assert.rejects(planGemini(secondRoot, true, env, failures.fetcher), /request budget is exhausted/);
  await assert.rejects(planGemini(secondRoot, true, env, unavailable), /request budget is exhausted/);
  assert.equal(failures.prompts.length, 2);
});

test('Gemini requires a key and Free Tier confirmation, and does not retry an ambiguous POST', async t => {
  const root = await temp(t);
  await assert.rejects(planGemini(root, true, {}, unavailable), /GEMINI_API_KEY is missing/);
  await assert.rejects(planGemini(root, false, env, unavailable), /Free Tier project/);
  const mock = mockProvider([Error('private transport details')]);
  await assert.rejects(planGemini(root, true, env, mock.fetcher), /^Error: Gemini POST transport failed/);
  await assert.rejects(planGemini(root, true, env, unavailable), /outcome is unknown/);
  assert.equal(mock.prompts.length, 1);
});

test('Gemini distinguishes a configurable deadline, socket failure, response body failure, and HTTP rejection', async () => {
  assert.equal(geminiTimeoutMs(), 300000);
  assert.equal(geminiTimeoutMs('1000'), 1000);
  assert.throws(() => geminiTimeoutMs('300001'), /GEMINI_REQUEST_TIMEOUT_MS/);
  const slow: typeof fetch = async (_url, init) => {
    await delay(3000, undefined, { signal: init?.signal ?? undefined });
    assert.fail('Configured deadline did not abort the request');
  };
  await assert.rejects(geminiProvider('gemini-3.8-flash', 'fake-key', slow, 1000).generate('mock'),
    /POST timed out before response headers after \d+ ms \(deadline 1000 ms\)/);
  const socket = Object.assign(new Error('private connection details'), { code: 'UND_ERR_SOCKET' });
  const reset: typeof fetch = async () => { throw new TypeError('private transport details', { cause: socket }); };
  await assert.rejects(geminiProvider('gemini-3.8-flash', 'fake-key', reset).generate('mock'), error => {
    assert.match(String(error), /POST transport failed before response headers .*\[UND_ERR_SOCKET\]/);
    assert.doesNotMatch(String(error), /private|fake-key/);
    return true;
  });
  const bodyError: typeof fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.error(socket); }
  }));
  await assert.rejects(geminiProvider('gemini-3.8-flash', 'fake-key', bodyError).generate('mock'),
    /while reading the response body .*\[UND_ERR_SOCKET\]/);
  const rejection: typeof fetch = async () => new Response('private provider data', { status: 400 });
  await assert.rejects(geminiProvider('gemini-3.8-flash', 'fake-key', rejection).generate('mock'),
    /^Error: Gemini POST returned HTTP 400 after \d+ ms\.$/);
});

test('Gemini explicitly recovers an unknown first outcome using only the remaining request', async t => {
  const root = await temp(t);
  const mock = mockProvider([Error('connection interrupted'), envelope(await mockStoryboard())]);
  await assert.rejects(planGemini(root, true, env, mock.fetcher, true), /requires an existing attempt/);
  await assert.rejects(planGemini(root, true, env, mock.fetcher), /transport failed/);
  const failedRequest = path.join(root, 'local', 'solar-panel', 'gemini-p20-r3', 'gemini-request-1.json');
  const original = await fs.readFile(failedRequest, 'utf8');
  await assert.rejects(planGemini(root, true, env, unavailable), /outcome is unknown/);
  const run = await planGemini(root, true, env, mock.fetcher, true);
  assert.equal(run.acceptedAttempt, 2);
  assert.equal(run.generationRequests, 2);
  assert.equal(run.providerCalls, 1);
  assert.equal(run.modelChecks, 0);
  assert.equal(mock.prompts.length, 2);
  assert.equal(mock.prompts[0], mock.prompts[1]);
  assert.equal(await fs.readFile(failedRequest, 'utf8'), original);
  assert.equal((await planGemini(root, false, {}, unavailable)).providerCalls, 0);

  const interruptedRoot = await temp(t);
  const interrupted = mockProvider([Error('connection interrupted'), Error('connection interrupted')]);
  await assert.rejects(planGemini(interruptedRoot, true, env, interrupted.fetcher), /transport failed/);
  await assert.rejects(planGemini(interruptedRoot, true, env, interrupted.fetcher, true), /transport failed/);
  await assert.rejects(planGemini(interruptedRoot, true, env, unavailable, true), /request budget is exhausted/);
});
test('offline exhausted experiment recovers normalized content while preserving original failure report and response', async t => {
  const root = await temp(t);
  const draft = await mockStoryboard();
  const scene = draft.scenes.find(s => s.visual.mode === 'vector')!;
  const object = scene.visual.objects.find(o => o.kind === 'circle')!;
  const mutable = object as unknown as Record<string, unknown>;
  const originalGeometry = [mutable.cx, mutable.cy, mutable.r];
  mutable.geometry = originalGeometry;
  for (const field of ['cx','cy','r','fillToken']) delete mutable[field];
  const raw = envelope(draft);
  const dir = path.join(root,'local','solar-panel','gemini-p20-r3');
  await fs.mkdir(dir,{recursive:true});
  const record = {model:env.GEMINI_MODEL,startedAt:'2026-12-19T00:00:00.000Z'};
  await fs.writeFile(path.join(dir,'gemini-request-1.json'),JSON.stringify(record));
  await fs.writeFile(path.join(dir,'gemini-request-2.json'),JSON.stringify({...record,retryUnknown:true}));
  await fs.writeFile(path.join(dir,'gemini-response-2.json'),raw);
  const failure = JSON.stringify({historical:'failed before normalization'});
  await fs.writeFile(path.join(dir,'gemini-report.json'),failure);
  const result = await planGemini(root,false,{},unavailable);
  assert.equal(result.providerCalls,0);
  assert.equal(result.modelChecks,0);
  assert.equal(result.acceptedAttempt,2);
  assert.equal(result.state,'awaiting-approval');
  assert.ok(result.normalization.changes!.length>0);
  assert.equal(await fs.readFile(path.join(dir,'gemini-report.json'),'utf8'),failure);
  assert.equal(await fs.readFile(path.join(dir,'gemini-response-2.json'),'utf8'),raw);
  assert.equal(await fs.readFile(path.join(root,result.run,'gemini-response-2.json'),'utf8'),raw);
  assert.equal((await planGemini(root,false,{},unavailable)).planHash,result.planHash);
});

test('custom topic and script use an independent journal with the requested narrator', async t => {
  const root=await temp(t),draft=await mockStoryboard(),mock=mockProvider([envelope(draft)]);
  const custom={topic:'A new topic',script:'A supplied script.',voicePreset:'indian-english-male' as const};
  const result=await planGemini(root,true,env,mock.fetcher,false,custom);
  assert.match(result.run,/^local\/topic-/);
  const plan=planSchema.parse(JSON.parse(await fs.readFile(path.join(root,result.run,'plan.json'),'utf8')));
  assert.equal(plan.input.topic,custom.topic);
  assert.equal(plan.input.script,custom.script);
  assert.equal(plan.input.voicePreset,custom.voicePreset);
  assert.match(mock.prompts[0],/A supplied script/);
  assert.equal((await planGemini(root,false,{},unavailable,false,custom)).providerCalls,0);
});

test('single-attempt experiment preserves invalid response and never sends a corrective request',async t=>{
 const root=await temp(t),draft=await mockStoryboard();
 draft.scenes[0].composition!.beats[0].targetId='missing';
 const mock=mockProvider([envelope(draft)]);
 await assert.rejects(planGemini(root,true,env,mock.fetcher,false,{topic:'Single attempt test'},true),/request budget is exhausted/);
 assert.equal(mock.prompts.length,1);
 await assert.rejects(planGemini(root,false,{},unavailable,false,{topic:'Single attempt test'},true),/request budget is exhausted/);
});
