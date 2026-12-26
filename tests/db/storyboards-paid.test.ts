import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGeneratedStoryboard } from '../../src/storyboards/planner.ts';
import { paidModelIds, paidRequest, paidRoute, paidSpendLimitMicros, type PaidModel } from '../../src/storyboards/paid.ts';
import { paidKeyHash } from '../../src/storyboards/paid-evidence.ts';
import { storyboardProvider } from '../../src/storyboards/provider.ts';
import { brief, output, pilotEnv } from './storyboard-fixture.ts';

export const terra = paidModelIds[0];
export const paidEnv = { ...pilotEnv, VIDEOCRAFT_STORYBOARD_MODE: 'paid',
  VIDEOCRAFT_STORYBOARD_PAID_AUTHORIZED: '1', VIDEOCRAFT_STORYBOARD_PAID_NO_BYOK: '1', OPENROUTER_STORYBOARD_MODEL: terra };
export function paidMetadata(model: PaidModel) {
  const primary = model === terra;
  return { data: { id: model, endpoints: [{ tag: 'openai' }, {
    tag: paidRoute, status: 0, model_id: model, name: 'Google | ' + model + (primary ? '-20261026' : '-20261117'),
    supported_parameters: ['response_format', 'structured_outputs', 'reasoning', 'max_tokens'], max_completion_tokens: 128000,
    pricing: { prompt: primary ? '0.000001' : '0.000002', completion: primary ? '0.000005' : '0.00001',
      input_cache_write: primary ? '0.00000125' : '0.0000025', overrides: [{ min_prompt_tokens: 272000 }] }
  }] } };
}
export const nativeOutput = { ...output, scenes: output.scenes.map(scene => ({
  ...scene, pronunciation: null, visual: { ...scene.visual, objects: scene.visual.objects.map(object =>
    object.kind === 'semantic' ? { ...object, label: null, color: null, state: null } : { ...object, text: null }) }
})) };
function paidReply(model: PaidModel, content: unknown = nativeOutput, cost = .009) {
  return { id: 'gen-provider-mock', model, provider: 'Google', usage: { cost, is_byok: false, prompt_tokens: 2000, completion_tokens: 1500, total_tokens: 3500 },
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] };
}

test('F09 paid requests require an exact allowlisted model, opt-in, no BYOK confirmation and the scoped permit', () => {
  const forbidden = () => assert.fail('unexpected network access');
  for (const change of [
    { VIDEOCRAFT_STORYBOARD_PAID_AUTHORIZED: '' }, { VIDEOCRAFT_STORYBOARD_PAID_NO_BYOK: '' }, { VIDEOCRAFT_STORYBOARD_PILOT_PERMIT: '' },
    { OPENROUTER_STORYBOARD_MODEL: 'openrouter/auto' }, { OPENROUTER_STORYBOARD_MODEL: terra + ':nitro' }, { VIDEOCRAFT_STORYBOARD_MODE: 'disabled' }
  ]) assert.throws(() => storyboardProvider({ ...paidEnv, ...change }, forbidden), { code: 'STORYBOARD_UNAVAILABLE' });
});

test('F09 sends native strict JSON with the pinned endpoint and cost estimate for each paid candidate', async () => {
  for (const model of paidModelIds) {
    const estimate = paidRequest(model, brief), seen: string[] = [];
    const provider = storyboardProvider({ ...paidEnv, OPENROUTER_STORYBOARD_MODEL: model }, async (url, req) => {
      const path = new URL(String(url)).pathname;
      seen.push(path);
      if (path.endsWith('/key')) return Response.json({ data: { limit: 1, limit_remaining: .90 } });
      if (path.endsWith('/endpoints')) return Response.json(paidMetadata(model));
      assert.equal(path, '/api/v1/chat/completions');
      assert.equal(req?.method, 'POST');
      assert.equal(req?.body, estimate.body);
      const body = JSON.parse(estimate.body);
      assert.equal(body.model, model);
      assert.deepEqual(body.provider.only, [paidRoute]);
      assert.equal(body.provider.allow_fallbacks, false);
      assert.equal(body.provider.require_parameters, true);
      assert.equal(body.provider.max_price.completion, model === terra ? 5 : 10);
      assert.equal(body.max_tokens, 4200);
      assert.equal(body.reasoning.effort, 'low');
      assert.equal(body.prompt_cache_options.mode, 'explicit');
      assert.equal(body.tools, undefined);
      assert.equal(body.models, undefined);
      assert.equal(body.response_format.type, 'json_schema');
      assert.equal(body.response_format.json_schema.strict, true);
      function inspect(schema: Record<string, unknown>) {
        if (schema.type === 'object') {
          assert.equal(schema.additionalProperties, false);
          assert.deepEqual(schema.required, Object.keys(schema.properties as object));
        }
        assert.equal(Object.hasOwn(schema, 'const'), false);
        for (const child of Object.values(schema)) if (child && typeof child === 'object') inspect(child as Record<string, unknown>);
      }
      inspect(body.response_format.json_schema.schema);
      assert.match(body.messages[0].content, /first two thirds of narration/);
      assert.match(body.messages[0].content, /For ProcessFlow, use only focus and set targetId to a label ID, never an arrow ID/);
      assert.match(body.messages[0].content, /For two vector beats, trace the cause first, then activate or focus the result/);
      assert.match(body.messages[0].content, /start plus durationMs leaves room before the scene ends/);
      return Response.json(paidReply(model));
    });
    assert.equal(provider.paidQuote?.(brief).estimateMicros, estimate.estimateMicros);
    assert.ok(estimate.estimateMicros > 0 && estimate.estimateMicros <= paidSpendLimitMicros);
    const result = await provider.run(brief, [], Date.now() + 30_000, async () => true);
    assert.equal(result.paidObservation?.generationId, 'gen-provider-mock');
    assert.equal(result.paidObservation?.costMicros, 9_000);
    const plan = readGeneratedStoryboard(result.output, brief);
    assert.equal(plan.scenes.length, 3);
    assert.equal(plan.scenes[0].composition?.beats[0].preset, 'trace');
    assert.equal(seen.filter(path => path.endsWith('/completions')).length, 1);
  }
  assert.ok(paidRequest(paidModelIds[1], brief).estimateMicros > paidRequest(terra, brief).estimateMicros);
});

test('F09 retains paid response evidence when the storyboard content fails parsing', async () => {
  const provider = storyboardProvider(paidEnv, async (url) => {
    if (String(url).endsWith('/key')) return Response.json({ data: { limit: 1, limit_remaining: 1 } });
    if (String(url).endsWith('/endpoints')) return Response.json(paidMetadata(terra));
    const reply = paidReply(terra);
    reply.choices[0].message.content = '{bad json';
    return Response.json(reply);
  });
  await assert.rejects(provider.run(brief, [], Date.now() + 20_000, async () => true), {
    code: 'PROVIDER_RESPONSE_INVALID', paidObservation: {
      generationId: 'gen-provider-mock', keyHash: paidKeyHash(paidEnv.OPENROUTER_API_KEY), costMicros: 9_000,
      inputTokens: 2000, outputTokens: 1500
    }
  });
});

test('F09 paid transport fails closed on capability, price or key-cap drift and never retries rejected output', async () => {
  const good = paidMetadata(terra);
  const noStructured = paidMetadata(terra);
  noStructured.data.endpoints[1].supported_parameters = ['response_format', 'reasoning', 'max_tokens'];
  const priceDrift = paidMetadata(terra);
  priceDrift.data.endpoints[1].pricing!.input_cache_write = '0.00001';
  const ambiguous = () => { throw Object.assign(new Error('private-upstream secret'), { code: 'UND_ERR_HEADERS_TIMEOUT' }); };
  for (const item of [
    { meta: noStructured, code: 'PAID_ENDPOINT_UNAVAILABLE', posts: 0 },
    { meta: priceDrift, code: 'PAID_ENDPOINT_UNAVAILABLE', posts: 0 },
    { cap: 2, code: 'PAID_KEY_LIMIT_REQUIRED', posts: 0 },
    { remaining: .001, code: 'PAID_KEY_LIMIT_REQUIRED', posts: 0 },
    { reply: () => Response.json(paidReply(terra, { ...nativeOutput, title: null })), code: 'PROVIDER_RESPONSE_INVALID', posts: 1 },
    { reply: () => Response.json(paidReply(terra, { ...nativeOutput, 'private-property': null })), code: 'PROVIDER_RESPONSE_INVALID', posts: 1 },
    { reply: () => Response.json(paidReply(terra, nativeOutput, .1)), code: 'PAID_ESTIMATE_EXCEEDED', posts: 1 },
    { reply: ambiguous, code: 'PROVIDER_OUTCOME_UNKNOWN', posts: 1 }
  ]) {
    let posts = 0;
    const provider = storyboardProvider(paidEnv, async (url, init) => {
      if (String(url).endsWith('/key')) return Response.json({ data: { limit: item.cap ?? 1, limit_remaining: item.remaining ?? 1 } });
      if (String(url).endsWith('/endpoints')) return Response.json(item.meta ?? good);
      assert.equal(init?.method, 'POST');
      posts++;
      return item.reply?.() ?? assert.fail('unexpected generation');
    });
    await assert.rejects(provider.run(brief, [], Date.now() + 20_000, async () => true), (error: Error & { code?: string }) => {
      assert.equal(error.code, item.code);
      assert.doesNotMatch(error.message, /private/);
      return true;
    });
    assert.equal(posts, item.posts);
  }
});
