import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planSchema } from '../../src/contracts/plan.ts';
import { plannerPrompt, readGeneratedStoryboard, storyboardHashes, storyboardOutput } from '../../src/storyboards/planner.ts';
import { openRouterModel, storyboardProvider } from '../../src/storyboards/provider.ts';
import { brief, metadata, output, pilotEnv, providerOutput } from './storyboard-fixture.ts';

test('F09 sends one free-only forced tool request after fresh metadata verification', async () => {
  const methods: string[] = [];
  const provider = storyboardProvider(pilotEnv, async (url, init) => {
    methods.push(init?.method ?? 'GET');
    assert.equal(new URL(String(url)).origin, 'https://openrouter.ai');
    if (!init?.method) {
      assert.ok(String(url).endsWith(openRouterModel + '/endpoints'));
      assert.equal(init?.headers, undefined);
      return Response.json(metadata);
    }
    assert.ok(String(url).endsWith('/chat/completions'));
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, openRouterModel);
    assert.equal(body.max_tokens, 4200);
    assert.deepEqual(body.reasoning, { effort: 'low', exclude: true });
    assert.deepEqual(body.provider, {
      only: ['nvidia'], allow_fallbacks: false, require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 },
      options: { nvidia: { reasoning_budget: 1000 } }
    });
    const reservedPayloadRoom = body.max_tokens - body.provider.options.nvidia.reasoning_budget;
    assert.equal(reservedPayloadRoom, 3200);
    assert.equal(body.tool_choice.function.name, 'submit_storyboard');
    assert.equal(body.response_format, undefined);
    assert.equal(body.models, undefined);
    assert.deepEqual(body.messages, [{ role: 'user', content: plannerPrompt(brief, []) }]);
    const response = providerOutput();
    // A byte-size check on the complete fixture, separate from live tokenizer measurements.
    assert.ok(Buffer.byteLength(JSON.stringify(response.choices[0].message.tool_calls)) < reservedPayloadRoom);
    return Response.json({ ...response, usage: { ...response.usage, completion_tokens: 2100, total_tokens: 3100,
      completion_tokens_details: { reasoning_tokens: 1000 } } });
  });
  const result = await provider.run(brief, [], Date.now() + 20_000, async () => true);
  assert.deepEqual(methods, ['GET', 'POST']);
  assert.deepEqual(result.output, output);
  assert.equal(result.usage?.totalTokens, 3100);
  assert.equal(readGeneratedStoryboard(result.output, brief).scenes.length, 3);
});

test('F09 refuses paid, inactive or incompatible metadata and refuses private briefs before POST', async () => {
  assert.throws(() => storyboardProvider({ ...pilotEnv, OPENROUTER_STORYBOARD_MODEL: openRouterModel.replace(':free', '') }));
  assert.throws(() => storyboardProvider({ ...pilotEnv, VIDEOCRAFT_STORYBOARD_MODE: 'fixture' }));
  for (const change of [{ pricing: { prompt: '0.001', completion: '0' } }, { status: -1 }, { supported_parameters: ['max_tokens'] }]) {
    let requests = 0;
    const provider = storyboardProvider(pilotEnv, async (_url, init) => {
      requests++;
      assert.equal(init?.method, undefined);
      return Response.json({ data: { ...metadata.data, endpoints: [{ ...metadata.data.endpoints[0], ...change }] } });
    });
    await assert.rejects(provider.run(brief, [], Date.now() + 20_000, async () => true), { code: 'FREE_MODEL_UNAVAILABLE' });
    assert.equal(requests, 1);
  }
  const noNetwork = storyboardProvider(pilotEnv, async () => assert.fail('unexpected network request'));
  await assert.rejects(noNetwork.run({ ...brief, notes: 'private notes' }, [], Date.now() + 20_000, async () => true), { code: 'PILOT_BRIEF_REQUIRED' });
  await assert.rejects(noNetwork.run(brief, [{ role: 'user', text: 'private context' }], Date.now() + 20_000, async () => true), { code: 'PILOT_BRIEF_REQUIRED' });
  const revoked = storyboardProvider(pilotEnv, async (_url, init) => {
    assert.equal(init?.method, undefined);
    return Response.json(metadata);
  });
  await assert.rejects(revoked.run(brief, [], Date.now() + 20_000, async () => false), { code: 'ACCESS_DISABLED' });
});

test('F09 surfaces redacted failures and does not retry malformed, rejected or ambiguous generation', async () => {
  const cases = [
    { response: () => Response.json(providerOutput('private malformed response')), code: 'PROVIDER_RESPONSE_INVALID' },
    { response: () => Response.json(providerOutput(JSON.stringify(output), 'length')), code: 'PROVIDER_RESPONSE_INVALID' },
    { response: () => Response.json({ error: { message: 'private upstream body' } }, { status: 503 }), code: 'PROVIDER_OUTCOME_UNKNOWN', message: /HTTP 503/ },
    { response: () => Response.json({}, { status: 429 }), code: 'PROVIDER_QUOTA', message: /HTTP 429/ },
    { response: () => { throw Object.assign(new Error('private transport'), { code: 'UND_ERR_HEADERS_TIMEOUT' }); },
      code: 'PROVIDER_OUTCOME_UNKNOWN', message: /timed out before response headers.*deadline \d+ ms.*UND_ERR_HEADERS_TIMEOUT/ }
  ];
  for (const item of cases) {
    let posts = 0;
    const provider = storyboardProvider(pilotEnv, async (_url, init) => {
      if (init?.method !== 'POST') return Response.json(metadata);
      posts++;
      return item.response();
    });
    await assert.rejects(provider.run(brief, [], Date.now() + 20_000, async () => true), (error: Error & { code?: string }) => {
      assert.equal(error.code, item.code);
      if (item.message) assert.match(error.message, item.message);
      assert.doesNotMatch(error.message, /private/);
      return true;
    });
    assert.equal(posts, 1);
  }
});

test('F09 bounds the metadata and generation deadlines without spending the finalization reserve', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
  const timeout = t.mock.method(AbortSignal, 'timeout', originalTimeout);
  let attempts = 0;
  const provider = storyboardProvider(pilotEnv, async (_url, init) => {
    if (init?.method !== 'POST') return Response.json(metadata);
    attempts++;
    return Response.json(providerOutput());
  });
  await provider.run(brief, [], now + 150_000, async () => true);
  await provider.run(brief, [], now + 75_000, async () => true);
  await assert.rejects(provider.run(brief, [], now + 4_000, async () => true), { code: 'JOB_EXPIRED' });
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [8000, 100000, 8000, 71000, 8000]);
  assert.equal(attempts, 2);
});

test('F09 distinguishes response body, envelope and argument JSON failures at the token limit', async () => {
  const atLimit = () => {
    const response = providerOutput();
    return { ...response, usage: { ...response.usage, prompt_tokens: 2574, completion_tokens: 4200, total_tokens: 6774,
      completion_tokens_details: { reasoning_tokens: 4128 } } };
  };
  const badEnvelope = { ...atLimit(), provider: 'private unexpected provider' };
  const unexpectedFinish = atLimit();
  unexpectedFinish.choices[0].finish_reason = 'private unexpected finish';
  const invalidArgs = atLimit();
  invalidArgs.choices[0].message.tool_calls[0].function.arguments = '{"title":"private argument body"';
  const cases = [
    [() => new Response(null, { status: 200 }), /Response body is missing/],
    [() => new Response(new Uint8Array([0xff])), /not valid UTF-8 \(1 bytes\)/],
    [() => new Response('private raw response'), /Response body is not valid JSON/],
    [() => new Response('x'.repeat(256 * 1024 + 1)), /exceeded the 256 KiB limit/],
    [() => Response.json(badEnvelope), /envelope rejected at provider \(unexpected value\).*Finish: tool_calls.*4200\/4200.*4128 \(1000 requested\)/],
    [() => Response.json(unexpectedFinish), /envelope rejected at choices\.0\.finish_reason.*Finish: unreported or unrecognized/],
    [() => Response.json(invalidArgs), /tool arguments are not valid JSON.*Finish: tool_calls.*4200\/4200.*4128 \(1000 requested\).*Non-reasoning tokens: 72\. Tool calls: 1/]
  ] as const;
  const mock = (makeResponse: () => Response) => {
    let posts = 0;
    const provider = storyboardProvider(pilotEnv, async (_url, init) => {
      if (init?.method !== 'POST') return Response.json(metadata);
      posts++;
      return makeResponse();
    });
    return { run: () => provider.run(brief, [], Date.now() + 20_000, async () => true), posts: () => posts };
  };
  for (const [makeResponse, expected] of cases) {
    const request = mock(makeResponse);
    await assert.rejects(request.run(), (error: Error & { code?: string }) => {
      assert.equal(error.code, 'PROVIDER_RESPONSE_INVALID');
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /private/);
      assert.ok(error.message.length <= 500);
      return true;
    });
    assert.equal(request.posts(), 1);
  }
  const valid = mock(() => Response.json(atLimit()));
  assert.deepEqual((await valid.run()).output, output);
  assert.equal(valid.posts(), 1);
});

test('F09 validates portrait motion, source references and duration through the original engine schema', () => {
  const content = readGeneratedStoryboard(output, { ...brief, theme: 'dark' });
  assert.equal(content.scenes.length, 3);
  assert.equal(planSchema.parse({ ...content, ownerId: 'owner-test', projectId: 'project-test',
    versionId: 'version-test', parentVersionId: null }).input.theme, 'dark');
  assert.equal(storyboardHashes(content).contentHash, storyboardHashes(structuredClone(content)).contentHash);
  const longPrompt = plannerPrompt({ ...brief, targetSeconds: 90 }, [{ role: 'assistant', text: 'Relevant previously chosen hook' }]);
  assert.match(longPrompt, /7–12 scenes totaling 81–90/);
  assert.match(longPrompt, /Relevant previously chosen hook/);
  assert.match(longPrompt, /For upward motion put the destination first in a pair/);
  assert.match(longPrompt, /A label cannot change an icon into a different object or physical state/);
  const invalidCases: [edit: (plan: typeof output) => void, diagnostic: RegExp][] = [
    [plan => { Object.assign(plan.scenes[0].composition.beats[0].cue, { phrase: 'not present in narration' }); }, /Engine schema.*scenes\.0.*Unresolved phrase occurrence/],
    [plan => { plan.scenes[0].composition.beats[0].targetId = 'missing-object'; }, /Engine schema.*scenes\.0.*Unknown motion target/],
    [plan => { plan.scenes[0].sourceRefs.push('unknown-source' as never); }, /Engine schema.*Invalid lineage or source reference/],
    [plan => { plan.scenes[0].estimatedSeconds = 10; plan.scenes[1].estimatedSeconds = 13; }, /STORYBOARD_PACING: Total duration/],
    [plan => { Object.assign(plan.scenes[0].visual.objects[0], { d: 'arbitrary-geometry' }); }, /Planner schema.*unrecognized_keys/],
    [plan => { Object.assign(plan.scenes[0].composition.beats[0], { durationMs: 1600 });
      Object.assign(plan.scenes[0].composition.beats[0].cue, { phrase: 'air.' }); }, /Scene 1: Motion beat extends beyond/],
    [plan => { Object.assign(plan.scenes[0].narration[0], { text: 'Follow the water.' }); }, /STORYBOARD_PACING: Scene 1 narration rate/]
  ];
  for (const [edit, diagnostic] of invalidCases) {
    const invalid = structuredClone(output);
    edit(invalid);
    assert.throws(() => readGeneratedStoryboard(invalid, brief), (error: Error) => {
      assert.match(error.message, diagnostic);
      assert.doesNotMatch(error.message, /not present in narration|missing-object|unknown-source|arbitrary-geometry|Follow the water/);
      return true;
    });
  }
  for (const targetSeconds of [60, 90] as const) {
    const extended = { ...output, scenes: Array.from({ length: targetSeconds === 60 ? 6 : 9 }, (_, index) => {
      const scene = output.scenes[index % 3];
      return { ...scene, id: 'scene-' + (index + 1), composition: { ...scene.composition, layout: index === 0 ? 'hook' : 'split' } };
    }) };
    assert.equal(readGeneratedStoryboard(extended, { ...brief, targetSeconds }).scenes.length, extended.scenes.length);
  }
  const colorOnly = structuredClone(content);
  const subject = colorOnly.scenes[0].visual.objects[0];
  if (subject.kind !== 'semantic') assert.fail('fixture subject');
  subject.color = 'warm';
  assert.notEqual(storyboardHashes(content).contentHash, storyboardHashes(colorOnly).contentHash);
  assert.equal(storyboardHashes(content).storyHash, storyboardHashes(colorOnly).storyHash);
  colorOnly.scenes[0].composition!.beats[0].cue.phrase = 'sunlight warms';
  assert.notEqual(storyboardHashes(content).storyHash, storyboardHashes(colorOnly).storyHash);
});

test('F09 preserves the Terra overrun boundary and reports the rejected beat precisely', () => {
  const plan = storyboardOutput.parse(output);
  plan.scenes[0].estimatedSeconds = 10;
  plan.scenes[2].estimatedSeconds = 10;
  const scene = plan.scenes[1];
  scene.estimatedSeconds = 7;
  scene.narration[0].text = 'Sunlight warms the surface and sends water vapor upward into cooler air where it forms tiny droplets.';
  scene.composition.beats[0].cue.phrase = 'water vapor';
  const beat = { id: 'change', targetId: 'subject', cue: { blockId: 'narration', phrase: 'tiny droplets', occurrence: 1 },
    durationMs: 1000, preset: 'activate' as const };
  scene.composition.beats.push(beat);
  assert.throws(() => readGeneratedStoryboard(plan, brief), /Scene 2:.*Beat 2 runs from frame 185 to 215 \(exclusive\), scene ends at 210/);
  beat.durationMs = 834;
  assert.throws(() => readGeneratedStoryboard(plan, brief), /from frame 185 to 211/);
  beat.durationMs = 833;
  assert.equal(readGeneratedStoryboard(plan, brief).scenes[1].composition?.beats[1].durationMs, 833);
});

test('F09 checks 30/60/90-second plans at exact motion boundaries across presets and narration blocks', () => {
  for (const [targetSeconds, count, sceneIndex, preset] of [
    [30, 3, 0, 'focus'], [60, 6, 2, 'trace'], [90, 9, 8, 'activate']
  ] as const) {
    const plan = storyboardOutput.parse({ ...output, scenes: Array.from({ length: count }, (_, index) => ({
      ...output.scenes[index % 3], id: `scene-${index + 1}`,
      composition: { ...output.scenes[index % 3].composition, layout: index === 0 ? 'hook' : 'split' }
    })) });
    const scene = plan.scenes[sceneIndex];
    scene.narration = [
      { id: 'first-line', text: 'Warm air rises above the ground as cooler air' },
      { id: 'second-line', text: 'moves inward and carries moisture to the forming cloud.' }
    ];
    const beat = scene.composition.beats[0];
    Object.assign(beat, { preset, targetId: preset === 'trace' ? 'path' : 'subject', durationMs: 1000,
      cue: { blockId: 'second-line', phrase: 'forming cloud', occurrence: 1 } });
    const config = { ...brief, targetSeconds };
    assert.deepEqual(readGeneratedStoryboard(plan, config).scenes[sceneIndex].composition?.beats[0], beat);
    beat.durationMs = 1001;
    assert.throws(() => readGeneratedStoryboard(plan, config), /from frame 240 to 271 \(exclusive\), scene ends at 270/);
    beat.durationMs = 1000;
    scene.pronunciation = [{ cue: { blockId: 'first-line', phrase: 'Warm', occurrence: 1 }, spoken: 'Warm moving packets' }];
    assert.throws(() => readGeneratedStoryboard(plan, config), /from frame 243 to 273/);
    beat.cue.phrase = 'carries moisture';
    assert.deepEqual(readGeneratedStoryboard(plan, config).scenes[sceneIndex].composition?.beats[0], beat);
  }
});
