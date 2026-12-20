import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixture } from '../src/pipeline/fixture.ts';
import { planGroq } from '../src/pipeline/groq.ts';

const model = 'openai/gpt-oss-120b';
const env = { GROQ_MODEL: model, GROQ_API_KEY: 'mock-key' };
const custom = { topic: 'Mock topic' };

test('Groq preserves raw output, validates with shared contracts and replays without new requests', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'videocraft-groq-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixturePlan = await fixture('water-atlas-p12');
  const draft = { title: fixturePlan.title, objective: fixturePlan.objective,
    scenes: fixturePlan.scenes.map(({ pronunciation, events, sourceRefs, ...scene }) => ({ ...scene, estimatedSeconds: 9 })) };
  const raw = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(draft) } }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } });
  const methods: string[] = [];
  const mock: typeof fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.groq\.com\/openai\/v1\//);
    methods.push(init!.method!);
    if (init?.method === 'GET') return Response.json({ id: model, active: true });
    const body = JSON.parse(String(init?.body));
    assert.equal(body.response_format.json_schema.strict, false);
    assert.match(body.messages[0].content, /Mock topic/);
    return new Response(raw);
  };
  const run = await planGroq(root, true, custom, env, mock);
  assert.deepEqual(methods, ['GET', 'POST']);
  assert.equal(run.state, 'awaiting-approval');
  assert.equal(await readFile(path.join(root, run.run, 'groq-response.json'), 'utf8'), raw);
  const replay = await planGroq(root, false, custom, {}, async () => assert.fail('Unexpected request'));
  assert.equal(replay.planHash, run.planHash);
  assert.equal(replay.providerCalls, 0);
});

test('Groq invalid output exhausts generation budget and preserves evidence', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'videocraft-groq-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let posts = 0;
  const mock: typeof fetch = async (_, init) => {
    if (init?.method === 'GET') return Response.json({ id: model, active: true });
    posts++;
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }] });
  };
  await assert.rejects(planGroq(root, true, custom, env, mock), /request budget exhausted/);
  await assert.rejects(planGroq(root, true, custom, env, mock), /request budget exhausted/);
  assert.equal(posts, 1);
});
