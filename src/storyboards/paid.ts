import 'server-only';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import type { DraftConfig } from '../projects/draft-model.ts';
import { nativePlannerPrompt, nativeStoryboardOutput } from './planner.ts';

export const paidModelIds = ['openai/gpt-6.1-terra', 'openai/gpt-6.2-sol'] as const;
export type PaidModel = typeof paidModelIds[number];
export const paidRoute = 'google-vertex/global';
export const paidOutputTokens = 4200;
export const paidSpendLimitMicros = 100_000;
const inputTokenCeiling = 12_000;
const providerTokenAllowance = 2048;
const rates = {
  'openai/gpt-6.1-terra': { prompt: 1, completion: 5, cacheWrite: 1.25, canonical: 'openai/gpt-6.1-terra-20261026' },
  'openai/gpt-6.2-sol': { prompt: 2, completion: 10, cacheWrite: 2.5, canonical: 'openai/gpt-6.2-sol-20261117' }
};
const { $schema: _schema, ...schema } = zodToJsonSchema(nativeStoryboardOutput, { $refStrategy: 'none' });
// OpenAI's strict subset supports a single-value enum for a literal.
const strictSchema = JSON.parse(JSON.stringify(schema, (field, value) =>
  field === 'const' ? undefined : value && typeof value === 'object' && Object.hasOwn(value, 'const')
    ? { ...value, enum: [value.const] } : value)) as object;

export function paidRequest(model: PaidModel, config: DraftConfig) {
  const rate = rates[model];
  const payload = {
    model, stream: false, max_tokens: paidOutputTokens, reasoning: { effort: 'low', exclude: true },
    prompt_cache_options: { mode: 'explicit' },
    provider: { only: [paidRoute], require_parameters: true, allow_fallbacks: false,
      max_price: { prompt: rate.prompt, completion: rate.completion, request: 0, image: 0 } },
    messages: [{ role: 'user', content: nativePlannerPrompt(config) }],
    response_format: { type: 'json_schema', json_schema: { name: 'videocraft_storyboard', strict: true, schema: strictSchema } }
  };
  const body = JSON.stringify(payload);
  // Bound the request conservatively by its full UTF-8 byte count plus provider framing.
  const inputTokens = Buffer.byteLength(body) + providerTokenAllowance;
  if (inputTokens > inputTokenCeiling) throw new HttpFailure(422, 'PAID_INPUT_LIMIT', 'The paid pilot request exceeds its input limit.');
  const estimateMicros = Math.ceil(inputTokens * Math.max(rate.prompt, rate.cacheWrite) + paidOutputTokens * rate.completion);
  if (estimateMicros > paidSpendLimitMicros) throw new HttpFailure(422, 'PAID_BUDGET_EXHAUSTED', 'The request exceeds the paid evaluation limit.');
  return { body, inputTokens, estimateMicros, requestHash: key({ payload, estimateMicros }) };
}

const price = z.union([z.number().finite().nonnegative(), z.string().regex(/^\d+(?:\.\d+)?$/).transform(Number)]).pipe(z.number().finite().nonnegative());
const endpointList = z.object({ data: z.object({
  id: z.string(), endpoints: z.array(z.object({ tag: z.string() }).passthrough())
}) });
const endpointSchema = z.object({
    tag: z.string(), status: z.number(), model_id: z.string(), name: z.string(),
    supported_parameters: z.array(z.string()), max_completion_tokens: z.number(),
    pricing: z.object({ prompt: price, completion: price, input_cache_write: price, input_cache_read: price.optional(),
      request: price.optional(), internal_reasoning: price.optional(),
      overrides: z.array(z.object({ min_prompt_tokens: z.number().int().nonnegative() })).optional()
    }).passthrough()
});
const required = ['response_format', 'structured_outputs', 'reasoning', 'max_tokens'];
export function eligiblePaidEndpoint(value: unknown, model: PaidModel, inputTokens: number) {
  const result = endpointList.safeParse(value);
  if (!result.success || result.data.data.id !== model) return false;
  const matching = result.data.data.endpoints.filter(entry => entry.tag === paidRoute);
  if (matching.length !== 1) return false;
  const selected = endpointSchema.safeParse(matching[0]);
  if (!selected.success) return false;
  const route = selected.data, rate = rates[model], prices = route.pricing;
  return route.status === 0 && route.model_id === model && route.name === 'Google | ' + rate.canonical &&
    route.max_completion_tokens >= paidOutputTokens && required.every(name => route.supported_parameters.includes(name)) &&
    prices.prompt * 1_000_000 <= rate.prompt && prices.completion * 1_000_000 <= rate.completion &&
    prices.input_cache_write * 1_000_000 <= rate.cacheWrite &&
    (prices.input_cache_read ?? 0) * 1_000_000 <= rate.cacheWrite &&
    (prices.request ?? 0) === 0 && (prices.internal_reasoning ?? 0) === 0 &&
    !prices.overrides?.some(override => override.min_prompt_tokens <= inputTokens);
}
export function expectedPaidModel(value: string, model: PaidModel) { return value === model || value === rates[model].canonical; }

const keySchema = z.object({ data: z.object({ limit: z.literal(1), limit_remaining: z.number().finite().nonnegative() }) });
export function paidKeyWithinLimit(value: unknown, estimateMicros: number) {
  const result = keySchema.safeParse(value);
  return result.success && result.data.data.limit_remaining >= estimateMicros / 1_000_000;
}
