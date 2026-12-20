import { z } from 'zod';
import { storyboardSchema } from './gemini.ts';

export const groqModel = z.literal('openai/gpt-oss-120b');
export const groqResponse = z.object({
  choices: z.array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().int().nonnegative(), completion_tokens: z.number().int().nonnegative(), total_tokens: z.number().int().nonnegative() }).passthrough().optional()
});

export function groqProvider(model: z.infer<typeof groqModel>, key: string, fetcher = fetch) {
  async function request(route: string, body?: object) {
    const method = body ? 'POST' : 'GET';
    let response: Response;
    try {
      response = await fetcher('https://api.groq.com/openai/v1/' + route, {
        method, redirect: 'error', signal: AbortSignal.timeout(body ? 300000 : 15000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      });
    } catch { throw Error('Groq ' + method + ' transport failed or timed out. No automatic retry.'); }
    if (!response.ok) throw Error('Groq ' + method + ' returned HTTP ' + response.status + '. No automatic retry.');
    const raw = await response.text().catch(() => { throw Error('Groq response body interrupted.'); });
    if (Buffer.byteLength(raw) > 512000) throw Error('Groq response exceeded local size limit');
    return raw;
  }
  return {
    async checkModel() {
      const metadata = z.object({ id: groqModel, active: z.literal(true) }).parse(JSON.parse(await request('models/' + model)));
      return metadata;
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
