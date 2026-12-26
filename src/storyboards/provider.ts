import 'server-only';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { safeTransportCode } from '../providers/request-diagnostics.ts';
import type { DraftConfig } from '../projects/draft-model.ts';
import { projectId } from '../projects/model.ts';
import { HttpFailure } from '../http/request.ts';
import { pilotTopic } from './model.ts';
import { decodeNativeStoryboard, plannerPrompt, storyboardOutput } from './planner.ts';
import { eligiblePaidEndpoint, expectedPaidModel, paidKeyWithinLimit, paidModelIds, paidOutputTokens, paidRequest } from './paid.ts';
import { generationIdSchema, paidKeyHash, paidObservationSchema, paidProviderNames, usdMicros, type PaidObservation } from './paid-evidence.ts';

export const openRouterModel = 'nvidia/nemotron-3-ultra-550b-a55b:free';
const endpoint = 'https://openrouter.ai/api/v1/';
const toolName = 'submit_storyboard';
const outputTokenLimit = 4200;
const reasoningTokenBudget = 1000;
const parameters = zodToJsonSchema(storyboardOutput, { $refStrategy: 'none' });
const supported = ['tools', 'tool_choice', 'max_tokens', 'reasoning'];
const metadata = z.object({ data: z.object({ id: z.literal(openRouterModel), endpoints: z.array(z.object({
  tag: z.literal('nvidia'), status: z.literal(0), supported_parameters: z.array(z.string()),
  pricing: z.record(z.union([z.string(), z.number()])).refine(pricing =>
    pricing.prompt !== undefined && pricing.completion !== undefined &&
    Object.values(pricing).every(value => value === '0' || value === 0 || typeof value === 'string' && /^0\.0+$/.test(value)))
})).length(1) }) });
const count = z.number().int().min(0).max(2147483647);
const responseSchema = z.object({
  model: z.enum([openRouterModel, 'nvidia/nemotron-3-ultra-550b-a55b-20260604:free']),
  provider: z.string().refine(provider => provider.toLowerCase() === 'nvidia'),
  error: z.never().optional(),
  choices: z.array(z.object({ finish_reason: z.literal('tool_calls'), error: z.never().optional(), message: z.object({
    refusal: z.null().optional(),
    tool_calls: z.array(z.object({ type: z.literal('function'), function: z.object({
      name: z.literal(toolName), arguments: z.string().max(128_000)
    }) })).length(1)
  }) })).length(1),
  usage: z.object({ cost: z.literal(0), prompt_tokens: count, completion_tokens: count, total_tokens: count }).optional()
});

type Context = { role: 'user' | 'assistant'; text: string }[];
type Usage = { inputTokens: number; outputTokens: number; totalTokens: number };
type Pilot = { ownerId: string; projectId: string; permit: string };
export type StoryboardProvider = {
  model: string; mode: 'live' | 'fixture'; pilot?: Pilot;
  paidQuote?: (config: DraftConfig) => { estimateMicros: number; requestHash: string };
  run(config: DraftConfig, context: Context, deadline: number, canSend: () => Promise<boolean>): Promise<{ output: unknown; usage?: Usage; paidObservation?: PaidObservation }>;
};

export class StoryboardProviderError extends Error {
  readonly code: string;
  readonly usage?: Usage;
  readonly paidObservation?: PaidObservation;
  constructor(code: string, message: string, usage?: Usage, paidObservation?: PaidObservation) {
    super(message); this.code = code; this.usage = usage; this.paidObservation = paidObservation;
  }
}
const metadataUnavailable = () => new StoryboardProviderError('FREE_MODEL_UNAVAILABLE', 'OpenRouter did not confirm the free NVIDIA endpoint and required parameters.');
const invalidOutput = (status: number, reason: string, usage?: Usage, paidObservation?: PaidObservation) =>
  new StoryboardProviderError('PROVIDER_RESPONSE_INVALID', `OpenRouter HTTP ${status}: ${reason}`, usage, paidObservation);

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const reportedCount = (value: unknown) => count.safeParse(value).data;
const finishReasons = z.enum(['tool_calls', 'stop', 'length', 'content_filter', 'error']);
const envelopeFields = new Set(['model', 'provider', 'error', 'choices', 'finish_reason', 'message', 'refusal', 'content', 'is_byok',
  'tool_calls', 'type', 'function', 'name', 'arguments', 'usage', 'cost', 'prompt_tokens', 'completion_tokens', 'total_tokens']);

function responseEvidence(value: unknown, paid = false) {
  const response = object(value), usage = object(response.usage);
  const inputTokens = reportedCount(usage.prompt_tokens), outputTokens = reportedCount(usage.completion_tokens);
  const totalTokens = reportedCount(usage.total_tokens);
  const reasoningTokens = reportedCount(object(usage.completion_tokens_details).reasoning_tokens);
  const nonReasoningTokens = outputTokens !== undefined && reasoningTokens !== undefined && outputTokens >= reasoningTokens
    ? outputTokens - reasoningTokens : undefined;
  const choice = Array.isArray(response.choices) ? object(response.choices[0]) : {};
  const calls = object(choice.message).tool_calls;
  const finish = finishReasons.safeParse(choice.finish_reason).data ?? 'unreported or unrecognized';
  return {
    usage: inputTokens !== undefined && outputTokens !== undefined && totalTokens !== undefined
      ? { inputTokens, outputTokens, totalTokens } : undefined,
    detail: `Finish: ${finish}. Output tokens: ${outputTokens ?? 'unreported'}/${paid ? paidOutputTokens : outputTokenLimit} limit. ` +
      `Reasoning tokens: ${reasoningTokens ?? 'unreported'}${paid ? '' : ` (${reasoningTokenBudget} requested)`}.` + ' ' +
      `Non-reasoning tokens: ${nonReasoningTokens ?? 'unreported'}. Tool calls: ${Array.isArray(calls) ? calls.length : 'unreported'}.`
  };
}

function envelopeIssue(issue: z.ZodIssue) {
  // Never persist Zod's messages, received values, or arbitrary upstream keys.
  const path = issue.path.every(part => typeof part === 'number' || envelopeFields.has(part))
    ? issue.path.join('.') : '';
  const reason = issue.code === 'invalid_type' && issue.received === 'undefined' ? 'missing'
    : issue.code === 'custom' ? 'unexpected value' : issue.code;
  return `${path || 'response'} (${reason})`;
}

async function readBounded(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw invalidOutput(response.status, 'Response body is missing.');
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 256 * 1024) {
        void reader.cancel().catch(() => undefined);
        throw invalidOutput(response.status, 'Response body exceeded the 256 KiB limit.');
      }
      parts.push(value);
    }
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)); }
    catch { throw invalidOutput(response.status, `Response body is not valid UTF-8 (${bytes} bytes).`); }
    try { return JSON.parse(text) as unknown; }
    catch { throw invalidOutput(response.status, `Response body is not valid JSON (${bytes} bytes).`); }
  } finally { reader.releaseLock(); }
}

export function publicPilotBrief(config: DraftConfig) {
  return config.topic === pilotTopic && config.category === 'educational' && config.targetSeconds === 30 &&
    !config.notes && !config.script && !config.audience;
}

export function storyboardProvider(env = process.env, fetcher = fetch): StoryboardProvider {
  const pilot = z.object({ ownerId: projectId, projectId, permit: z.string().uuid() }).safeParse({
    ownerId: env.VIDEOCRAFT_STORYBOARD_PILOT_OWNER_ID, projectId: env.VIDEOCRAFT_STORYBOARD_PILOT_PROJECT_ID,
    permit: env.VIDEOCRAFT_STORYBOARD_PILOT_PERMIT
  });
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  const mode = env.VIDEOCRAFT_STORYBOARD_MODE;
  const paidModel = mode === 'paid' && env.VIDEOCRAFT_STORYBOARD_PAID_AUTHORIZED === '1' &&
    env.VIDEOCRAFT_STORYBOARD_PAID_NO_BYOK === '1'
    ? z.enum(paidModelIds).safeParse(env.OPENROUTER_STORYBOARD_MODEL).data : undefined;
  if (!pilot.success || !apiKey || (!paidModel && (mode !== 'live' || (env.OPENROUTER_STORYBOARD_MODEL ?? openRouterModel) !== openRouterModel)))
    throw new HttpFailure(503, 'STORYBOARD_UNAVAILABLE', 'Storyboard generation is awaiting an approved provider configuration.');

  const model = paidModel ?? openRouterModel;
  const headers = { Authorization: 'Bearer ' + apiKey };
  async function getMetadata(path: string, authenticated = false) {
    const result = await fetcher(endpoint + path, {
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8_000), ...(authenticated ? { headers } : {})
    });
    if (!result.ok) {
      void result.body?.cancel().catch(() => undefined);
      throw Error('Metadata not available');
    }
    return readBounded(result);
  }

  async function verifyEndpoint() {
    try {
      const { data } = metadata.parse(await getMetadata('models/' + model + '/endpoints'));
      if (!supported.every(name => data.endpoints[0].supported_parameters.includes(name))) throw metadataUnavailable();
    } catch { throw metadataUnavailable(); }
  }

  const nativeResponse = z.object({
    id: generationIdSchema.optional(),
    model: z.string().refine(value => Boolean(paidModel && expectedPaidModel(value, paidModel))),
    provider: z.enum(paidProviderNames), error: z.never().optional(),
    choices: z.array(z.object({ finish_reason: z.literal('stop'), error: z.never().optional(), message: z.object({
      refusal: z.null().optional(), content: z.string().min(1).max(128_000), tool_calls: z.array(z.never()).max(0).optional()
    }) })).length(1),
    usage: z.object({ cost: z.number().finite().nonnegative(), is_byok: z.literal(false).optional(),
      prompt_tokens: count, completion_tokens: count, total_tokens: count })
  });
  return { model, mode: 'live', pilot: pilot.data,
    ...(paidModel ? { paidQuote(config: DraftConfig) { return paidRequest(paidModel, config); } } : {}),
    async run(config, context, deadline, canSend) {
    if (!publicPilotBrief(config) || context.length) throw new StoryboardProviderError('PILOT_BRIEF_REQUIRED', 'Use the predefined public 30-second brief for this evaluation.');
    const paid = paidModel ? paidRequest(paidModel, config) : undefined;
    if (paidModel && paid) {
      const [route, account] = await Promise.all([
        getMetadata('models/' + model + '/endpoints', true).catch(() => null),
        getMetadata('key', true).catch(() => null)
      ]);
      if (!eligiblePaidEndpoint(route, paidModel, paid.inputTokens))
        throw new StoryboardProviderError('PAID_ENDPOINT_UNAVAILABLE', 'OpenRouter did not confirm the pinned endpoint, strict JSON support and approved prices.');
      if (!paidKeyWithinLimit(account, paid.estimateMicros))
        throw new StoryboardProviderError('PAID_KEY_LIMIT_REQUIRED', 'OpenRouter did not confirm the $1 key limit and sufficient remaining allowance.');
    } else await verifyEndpoint();
    if (!await canSend()) throw new StoryboardProviderError('ACCESS_DISABLED', 'The project or account is unavailable.');
    const timeout = Math.min(100_000, deadline - Date.now() - 4_000);
    if (timeout <= 0) throw new StoryboardProviderError('JOB_EXPIRED', 'The request expired before generation.');
    const signal = AbortSignal.timeout(timeout);
    const start = performance.now();
    function unknown(error: unknown, status?: number): never {
      const elapsed = Math.round(performance.now() - start);
      const code = safeTransportCode(error);
      const phase = status === undefined ? 'before response headers' : 'while reading the response';
      const timedOut = signal.aborted || code === 'ETIMEDOUT' || code?.endsWith('_TIMEOUT');
      throw new StoryboardProviderError('PROVIDER_OUTCOME_UNKNOWN', `OpenRouter ${timedOut ? 'timed out' : 'transport failed'} ${phase} after ${elapsed} ms (deadline ${timeout} ms).` +
        (status === undefined ? '' : ` HTTP ${status}.`) + (code ? ` Transport code ${code}.` : '') + ' Review usage before requesting another run.');
    }
    let result: Response;
    try {
      result = await fetcher(endpoint + 'chat/completions', {
        method: 'POST', redirect: 'error', cache: 'no-store', signal,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: paid?.body ?? JSON.stringify({
          model: openRouterModel, stream: false, max_tokens: outputTokenLimit, reasoning: { effort: 'low', exclude: true },
          provider: {
            only: ['nvidia'], allow_fallbacks: false, require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 },
            // NVIDIA-specific options are separate from the endpoint's supported_parameters list.
            options: { nvidia: { reasoning_budget: reasoningTokenBudget } }
          },
          messages: [{ role: 'user', content: plannerPrompt(config, []) }],
          tools: [{ type: 'function', function: { name: toolName, description: 'Return one complete validated storyboard candidate.', parameters } }],
          tool_choice: { type: 'function', function: { name: toolName } }
        })
      });
    } catch (error) { return unknown(error); }
    if (!result.ok) {
      void result.body?.cancel().catch(() => undefined);
      const status = result.status;
      const code = status === 402 || status === 429 ? 'PROVIDER_QUOTA' : status === 401 || status === 403
        ? 'PROVIDER_AUTH' : status >= 500 || status === 408 ? 'PROVIDER_OUTCOME_UNKNOWN' : 'PROVIDER_REJECTED';
      throw new StoryboardProviderError(code, `OpenRouter returned HTTP ${status}. Review provider status and usage before requesting another run.`);
    }
    let value: unknown;
    try { value = await readBounded(result); }
    catch (error) {
      if (error instanceof StoryboardProviderError) throw error;
      return unknown(error, result.status);
    }
    const evidence = responseEvidence(value, Boolean(paid));
    if (paid) {
      if (object(object(value).usage).is_byok === true)
        throw new StoryboardProviderError('PAID_ESTIMATE_EXCEEDED', 'OpenRouter reported a BYOK request. Paid evaluation is closed pending review.', evidence.usage);
      const response = nativeResponse.safeParse(value);
      if (!response.success) {
        const issues = response.error.issues.slice(0, 2).map(envelopeIssue).join(', ');
        throw invalidOutput(result.status, `Structured response envelope rejected at ${issues}. ${evidence.detail}`, evidence.usage);
      }
      const usage = response.data.usage;
      if (usage.cost > paid.estimateMicros / 1_000_000 || usage.prompt_tokens > paid.inputTokens || usage.completion_tokens > paidOutputTokens)
        throw new StoryboardProviderError('PAID_ESTIMATE_EXCEEDED', 'OpenRouter reported usage above the reserved estimate. Review spending before any new approval.', evidence.usage);
      const paidObservation = usage.is_byok === false ? paidObservationSchema.safeParse({
        generationId: response.data.id, keyHash: paidKeyHash(apiKey), costMicros: usdMicros(usage.cost),
        inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens
      }).data : undefined;
      let json: unknown;
      try { json = JSON.parse(response.data.choices[0].message.content); }
      catch { throw invalidOutput(result.status, `Structured storyboard content is not valid JSON. ${evidence.detail}`, evidence.usage, paidObservation); }
      try { return { output: decodeNativeStoryboard(json), usage: evidence.usage, paidObservation }; }
      catch { throw invalidOutput(result.status, `Structured storyboard content failed the native schema. ${evidence.detail}`, evidence.usage, paidObservation); }
    }
    const response = responseSchema.safeParse(value);
    if (!response.success) {
      const issues = response.error.issues.slice(0, 2).map(envelopeIssue).join(', ');
      throw invalidOutput(result.status, `Response envelope rejected at ${issues}. ${evidence.detail}`, evidence.usage);
    }
    const args = response.data.choices[0].message.tool_calls[0].function.arguments;
    try {
      return { output: JSON.parse(args) as unknown, ...(evidence.usage ? { usage: evidence.usage } : {}) };
    } catch {
      throw invalidOutput(result.status, `Storyboard tool arguments are not valid JSON (${Buffer.byteLength(args)} bytes). ${evidence.detail}`, evidence.usage);
    }
  } };
}
