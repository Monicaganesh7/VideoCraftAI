import { z } from 'zod';
import { storyboardSchema } from './gemini.ts';
import { ProviderRequestError, safeTransportCode } from './request-diagnostics.ts';

export const groqModel = z.literal('openai/gpt-oss-120b');
export const groqResponse = z.object({
  choices: z.array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string().nullable(), refusal: z.string().nullable().optional() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().int().nonnegative(), completion_tokens: z.number().int().nonnegative(), total_tokens: z.number().int().nonnegative() }).passthrough().optional()
});

export function groqProvider(model: z.infer<typeof groqModel>, key: string, fetcher = fetch, generationTimeoutMs = 300000) {
  async function request(route: string, body?: object) {
    const method = body ? 'POST' : 'GET';
    const timeoutMs = body ? generationTimeoutMs : 15000;
    const signal = AbortSignal.timeout(timeoutMs);
    const startedAt = performance.now();
    const elapsed = () => Math.round(performance.now() - startedAt);
    function failure(error: unknown, phase: 'before response headers' | 'while reading the response body', status?: number): never {
      const transportCode = safeTransportCode(error);
      const timedOut = signal.aborted || transportCode === 'ETIMEDOUT' || Boolean(transportCode?.endsWith('_TIMEOUT'));
      throw new ProviderRequestError('Groq', phase === 'before response headers' ? `Groq ${method} transport failed or timed out. No automatic retry.` : 'Groq response body interrupted.',
        { kind: 'transport', phase, elapsedMs: elapsed(), timeoutMs, timedOut, status, transportCode });
    }
    let response: Response;
    try {
      response = await fetcher('https://api.groq.com/openai/v1/' + route, {
        method, redirect: 'error', signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      });
    } catch (error) { failure(error, 'before response headers'); }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new ProviderRequestError('Groq', `Groq ${method} returned HTTP ${response.status}. No automatic retry.`,
        { kind: 'http', status: response.status, elapsedMs: elapsed() });
    }
    const raw = await response.text().catch(error => failure(error, 'while reading the response body', response.status));
    if (Buffer.byteLength(raw) > 512000) throw new ProviderRequestError('Groq', 'Groq response exceeded local size limit',
      { kind: 'response-size', status: response.status, elapsedMs: elapsed() });
    return raw;
  }
  return {
    async checkModel() {
      const metadata = z.object({ id: groqModel, active: z.literal(true) }).parse(JSON.parse(await request('models/' + model)));
      return metadata;
    },
    generateStructured(prompt: string, systemInstruction: string, schema: object, maxCompletionTokens: number) {
      return request('chat/completions', {
        model, messages: [{ role: 'system', content: systemInstruction }, { role: 'user', content: prompt }], reasoning_effort: 'low',
        max_completion_tokens: maxCompletionTokens,
        response_format: { type: 'json_schema', json_schema: { name: 'brainstorm_suggestions', strict: true, schema } }
      });
    },
    generate(prompt: string) {
      return request('chat/completions', {
        model, messages: [{ role: 'user', content: prompt }], reasoning_effort: 'low',
        max_completion_tokens: 5500,
        response_format: { type: 'json_schema', json_schema: { name: 'storyboard', strict: false, schema: storyboardSchema } }
      });
    }
  };
}
