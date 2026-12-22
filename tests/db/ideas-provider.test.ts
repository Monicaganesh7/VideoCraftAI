import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brainstormProvider, describeBrainstormFailure, type BrainstormInput } from '../../src/ideas/provider.ts';

const env = { VIDEOCRAFT_BRAINSTORM_MODE: 'live', VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT: '2',
  VIDEOCRAFT_GEMINI_FREE_TIER_CONFIRMED: '1', GEMINI_MODEL: 'gemini-3.8-flash', GEMINI_API_KEY: 'private-fixture-key' };
const input: BrainstormInput = {
  sourceDraftRevision: 1, config: { topic: '', notes: '', script: '', audience: '', category: 'educational', targetSeconds: 30,
    voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal' },
  prompt: 'Private fixture prompt', conversationId: 'conv_test', context: [], model: 'gemini-3.8-flash', mode: 'live', promptVersion: 1
};
const groqEnv = { VIDEOCRAFT_BRAINSTORM_MODE: 'live', VIDEOCRAFT_BRAINSTORM_PROVIDER: 'groq', VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT: '2',
  VIDEOCRAFT_GROQ_FREE_TIER_CONFIRMED: '1', GROQ_MODEL: 'openai/gpt-oss-120b', GROQ_API_KEY: 'private-groq-fixture-key' };
const groqInput: BrainstormInput = { ...input, model: 'openai/gpt-oss-120b', context: [{ role: 'assistant', text: '1. Earlier idea\n2. Earlier second idea' }] };
const validIdeas = { suggestions: ['Surprising contrast', 'Everyday analogy', 'Mini story'].map((topic, index) => ({
  topic, hook: `Opening hook ${index + 1}`, angle: `Creative angle ${index + 1}`, takeaway: `Useful takeaway ${index + 1}`
})) };
const groqEnvelope = (content: string, finish_reason = 'stop', refusal?: string) => ({ choices: [{ finish_reason, message: { content, ...(refusal ? { refusal } : {}) } }],
  usage: { prompt_tokens: 200, completion_tokens: 100, total_tokens: 300, completion_tokens_details: { reasoning_tokens: 20 } } });

async function failure(fetcher: typeof fetch) {
  let calls = 0;
  const provider = brainstormProvider(env, async (url, init) => { calls++; return fetcher(url, init); });
  let diagnostic: ReturnType<typeof describeBrainstormFailure> | undefined;
  await assert.rejects(provider.run(input), error => {
    diagnostic = describeBrainstormFailure(error);
    assert.doesNotMatch(diagnostic.message, /private-fixture-key|Private fixture prompt|private response|private transport/);
    assert.ok(diagnostic.message.length <= 500);
    return true;
  });
  assert.equal(calls, 1);
  return diagnostic!;
}

test('F08 retains actual HTTP rejection status without interpreting or storing provider response text', async () => {
  for (const [status, code] of [[400, 'PROVIDER_REJECTED'], [401, 'PROVIDER_AUTH'], [402, 'PROVIDER_QUOTA'], [403, 'PROVIDER_AUTH'],
    [404, 'PROVIDER_REJECTED'], [429, 'PROVIDER_QUOTA'], [500, 'PROVIDER_OUTCOME_UNKNOWN'], [503, 'PROVIDER_OUTCOME_UNKNOWN'],
    [504, 'PROVIDER_OUTCOME_UNKNOWN']] as const) {
    const result = await failure(async () => Response.json({ error: { message: 'private response private-fixture-key Private fixture prompt returned HTTP 429' } }, { status }));
    assert.equal(result.code, code);
    assert.match(result.message, new RegExp(`HTTP ${status} after \\d+ ms`));
  }
});

test('F08 distinguishes connection, timeout and response-body failures without allowing raw errors into the journal', async () => {
  const socket = Object.assign(new Error('private transport'), { code: 'UND_ERR_SOCKET' });
  const connection = await failure(async () => { throw new TypeError('private transport', { cause: socket }); });
  assert.equal(connection.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.match(connection.message, /transport failed before response headers.*UND_ERR_SOCKET/);
  const timeout = await failure(async () => { throw Object.assign(new Error('private transport'), { code: 'UND_ERR_HEADERS_TIMEOUT' }); });
  assert.match(timeout.message, /timed out before response headers.*deadline 30000 ms.*UND_ERR_HEADERS_TIMEOUT/);
  const body = await failure(async () => new Response(new ReadableStream({ start(controller) { controller.error(socket); } })));
  assert.match(body.message, /while reading the response body.*HTTP 200.*UND_ERR_SOCKET/);
  const unknownCode = await failure(async () => { throw Object.assign(new Error('private transport'), { code: 'private-fixture-key' }); });
  assert.equal(unknownCode.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.doesNotMatch(unknownCode.message, /Transport code/);
});

test('F08 rejects malformed, blocked and oversized successful responses without weakening suggestion validation', async () => {
  const body = { suggestions: [{ topic: 'Topic', hook: 'Hook', angle: 'Angle', takeaway: 'Takeaway' }] };
  const candidate = { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(body) }] } };
  const validBlockedCandidate = { ...candidate, content: { parts: [{ text: JSON.stringify({ suggestions: [1, 2, 3].map(index => ({ ...body.suggestions[0], topic: `Topic ${index}` })) }) }] } };
  for (const result of [
    await failure(async () => new Response('private response')),
    await failure(async () => Response.json({ candidates: [candidate] })),
    await failure(async () => Response.json({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [validBlockedCandidate] })),
    await failure(async () => new Response('x'.repeat(512001)))
  ]) assert.equal(result.code, 'PROVIDER_RESPONSE_INVALID');
});

test('F08 server selection is explicit, defaults to Gemini and sends Groq strict structured output only with its own verified configuration', async () => {
  assert.equal(brainstormProvider(env).model, 'gemini-3.8-flash');
  assert.equal(brainstormProvider({ ...groqEnv, ...env, VIDEOCRAFT_BRAINSTORM_PROVIDER: 'gemini' }).model, 'gemini-3.8-flash');
  for (const invalid of [
    { ...groqEnv, VIDEOCRAFT_GROQ_FREE_TIER_CONFIRMED: '' }, { ...groqEnv, GROQ_API_KEY: '' },
    { ...groqEnv, GROQ_MODEL: 'unapproved-model' }, { ...groqEnv, VIDEOCRAFT_BRAINSTORM_PROVIDER: 'auto' },
    { ...groqEnv, VIDEOCRAFT_BRAINSTORM_MODE: 'disabled' }, { ...groqEnv, VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT: '21' }
  ]) assert.throws(() => brainstormProvider(invalid, async () => assert.fail('Unexpected provider call')), { code: 'AI_NOT_CONFIGURED' });
  let calls = 0;
  const adapter = brainstormProvider({ ...env, ...groqEnv }, async (url, init) => {
    calls++;
    assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer private-groq-fixture-key');
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), null);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, 'openai/gpt-oss-120b');
    assert.equal(body.max_completion_tokens, 4096);
    assert.equal(body.reasoning_effort, 'low');
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.response_format.json_schema.schema.additionalProperties, false);
    assert.deepEqual(body.response_format.json_schema.schema.properties.suggestions.items.required, ['topic', 'hook', 'angle', 'takeaway']);
    assert.equal(body.response_format.json_schema.schema.properties.suggestions.items.additionalProperties, false);
    assert.match(body.messages[0].content, /3–5 distinct English video ideas/);
    assert.deepEqual(JSON.parse(body.messages[1].content), { savedSettings: groqInput.config, previousMessages: groqInput.context, currentRequest: groqInput.prompt });
    assert.equal(body.tools, undefined);
    return Response.json(groqEnvelope(JSON.stringify(validIdeas)));
  });
  assert.equal(adapter.model, 'openai/gpt-oss-120b');
  assert.equal(adapter.dailyLimit, 2);
  assert.equal(calls, 0);
  assert.deepEqual(await adapter.run(groqInput), { ...validIdeas, usage: { inputTokens: 200, outputTokens: 100, totalTokens: 300 } });
  assert.equal(calls, 1);
});

test('F08 Groq rejects invalid, incomplete or refused suggestions and never falls back to Gemini', async () => {
  for (const envelope of [groqEnvelope('{}'), groqEnvelope(JSON.stringify({ suggestions: validIdeas.suggestions.slice(0, 2) })),
    groqEnvelope(JSON.stringify({ suggestions: validIdeas.suggestions.map(idea => ({ ...idea, extra: 'unsafe' })) })),
    groqEnvelope(JSON.stringify({ suggestions: validIdeas.suggestions.map(idea => ({ ...idea, hook: 'x'.repeat(501) })) })),
    groqEnvelope(JSON.stringify(validIdeas), 'length'), groqEnvelope(JSON.stringify(validIdeas), 'stop', 'refusal')]) {
    let calls = 0;
    const adapter = brainstormProvider(groqEnv, async url => { calls++; assert.match(String(url), /^https:\/\/api\.groq\.com\//); return Response.json(envelope); });
    await assert.rejects(adapter.run(groqInput), error => describeBrainstormFailure(error).code === 'PROVIDER_RESPONSE_INVALID');
    assert.equal(calls, 1);
  }
});

test('F08 Groq failures preserve typed status, timeout, body interruption and secret redaction without retry or fallback', async () => {
  const cases: { fetcher: typeof fetch; code: string; message: RegExp }[] = [
    { fetcher: async () => Response.json({ error: { message: 'private-groq-fixture-key Private fixture prompt returned HTTP 400' } }, { status: 429 }), code: 'PROVIDER_QUOTA', message: /Groq returned HTTP 429/ },
    { fetcher: async () => new Response('private response', { status: 403 }), code: 'PROVIDER_AUTH', message: /Groq returned HTTP 403/ },
    { fetcher: async () => new Response('private response', { status: 400 }), code: 'PROVIDER_REJECTED', message: /Groq returned HTTP 400/ },
    { fetcher: async () => new Response('private response', { status: 503 }), code: 'PROVIDER_OUTCOME_UNKNOWN', message: /Groq returned HTTP 503.*temporarily unavailable/ },
    { fetcher: async () => { throw Object.assign(new Error('private transport'), { code: 'UND_ERR_HEADERS_TIMEOUT' }); }, code: 'PROVIDER_OUTCOME_UNKNOWN', message: /Groq timed out before response headers.*deadline 30000 ms.*UND_ERR_HEADERS_TIMEOUT/ },
    { fetcher: async () => new Response(new ReadableStream({ start(controller) { controller.error(Object.assign(new Error('private response'), { code: 'UND_ERR_SOCKET' })); } })), code: 'PROVIDER_OUTCOME_UNKNOWN', message: /Groq transport failed while reading the response body.*HTTP 200.*UND_ERR_SOCKET/ },
    { fetcher: async () => new Response('x'.repeat(512001)), code: 'PROVIDER_RESPONSE_INVALID', message: /Groq returned HTTP 200.*size limit/ }
  ];
  for (const entry of cases) {
    let calls = 0;
    const adapter = brainstormProvider({ ...env, ...groqEnv }, async (url, init) => { calls++; assert.match(String(url), /^https:\/\/api\.groq\.com\//); return entry.fetcher(url, init); });
    await assert.rejects(adapter.run(groqInput), error => {
      const diagnostic = describeBrainstormFailure(error);
      assert.equal(diagnostic.code, entry.code);
      assert.match(diagnostic.message, entry.message);
      assert.doesNotMatch(diagnostic.message, /private-groq-fixture-key|Private fixture prompt|private response|private transport/);
      return true;
    });
    assert.equal(calls, 1);
  }
});
