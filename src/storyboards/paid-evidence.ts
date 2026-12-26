import 'server-only';
import { z } from 'zod';
import { key } from '../pipeline/hash.ts';
import { expectedPaidModel, type PaidModel } from './paid.ts';

export const generationIdSchema = z.string().regex(/^gen-[A-Za-z0-9-]{1,120}$/);
const tokenCount = z.number().int().nonnegative().max(2147483647);
export const paidObservationSchema = z.object({
  generationId: generationIdSchema, keyHash: z.string().regex(/^[a-f0-9]{64}$/),
  costMicros: z.number().int().min(0).max(100_000), inputTokens: tokenCount, outputTokens: tokenCount
}).strict();
export type PaidObservation = z.infer<typeof paidObservationSchema>;
export const paidProviderNames = ['Google', 'Google Vertex', 'Google Vertex AI'] as const;
export const paidKeyHash = (apiKey: string) => key({ purpose: 'storyboard settlement', apiKey });
export const usdMicros = (dollars: number) => Math.ceil(dollars * 1_000_000);

const generationMetadata = z.object({ data: z.object({
  id: generationIdSchema, model: z.string(), provider_name: z.enum(paidProviderNames), is_byok: z.literal(false),
  finish_reason: z.literal('stop'), cancelled: z.literal(false).optional(), created_at: z.string().datetime({ offset: true }),
  total_cost: z.number().finite().nonnegative().max(0.1),
  native_tokens_prompt: tokenCount, native_tokens_completion: tokenCount
}) });

export async function verifyPaidCharge(observed: PaidObservation, model: PaidModel, startedAt: Date, finishedAt: Date,
  apiKey: string, fetcher = fetch) {
  if (!apiKey || observed.keyHash !== paidKeyHash(apiKey)) return null;
  try {
    const url = new URL('https://openrouter.ai/api/v1/generation');
    url.searchParams.set('id', observed.generationId);
    const response = await fetcher(url, {
      headers: { Authorization: 'Bearer ' + apiKey }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8_000)
    });
    if (!response.ok) { await response.body?.cancel(); return null; }
    const reader = response.body?.getReader();
    if (!reader) return null;
    const bytes: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 64 * 1024) { await reader.cancel(); return null; }
        bytes.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const result = generationMetadata.safeParse(JSON.parse(Buffer.concat(bytes).toString('utf8')));
    if (!result.success) return null;
    const metadata = result.data.data, created = Date.parse(metadata.created_at);
    // Provider timestamps may be rounded to whole seconds.
    if (metadata.id !== observed.generationId || !expectedPaidModel(metadata.model, model) ||
        created < startedAt.getTime() - 1000 || created > finishedAt.getTime() ||
        metadata.native_tokens_prompt !== observed.inputTokens || metadata.native_tokens_completion !== observed.outputTokens ||
        usdMicros(metadata.total_cost) !== observed.costMicros) return null;
    return observed.costMicros;
  } catch { return null; }
}
