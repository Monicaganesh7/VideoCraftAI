import { z } from 'zod';
import {assetNames} from '../visuals/semantic.ts';
import { count } from '../contracts/common.ts';
import { ProviderRequestError, safeTransportCode, type ProviderRequestDiagnostic } from './request-diagnostics.ts';

export const geminiModel = z.enum(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/';

const text = { type: 'string' };
const number = { type: 'number' };

const choice = (...values: string[]) => ({
  type: 'string',
  enum: values
});

const array = (
  items: object,
  _maxItems: number,
  _minItems = 0
) => ({
  type: 'array',
  items
});

const object = (
  properties: Record<string, object>,
  required = Object.keys(properties)
) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false
});
const token = choice('accent', 'secondary', 'ink', 'paper', 'mist', 'deep', 'light', 'warm');
const flags = { type: 'boolean' };
// Compact wire geometry avoids an expensive union of optional shape coordinates.
// The adapter decodes these arrays and validates every shape against strict Zod.
const shape = object({
  id: text, kind: choice('label', 'arrow', 'group', 'circle', 'ellipse', 'line', 'polygon', 'rect', 'path','semantic','connector'),
  geometry: { type: 'array', items: number, description: 'circle [cx,cy,r]; ellipse [cx,cy,rx,ry]; semantic [x,y,size] only when placing manually; rect [x,y,width,height]; line [x1,y1,x2,y2,width]; polygon [x1,y1,x2,y2,...]. Omit for other kinds.' },
  fillToken: { ...token, description: 'Required for painted shapes and lines. Omit for groups and component objects.' },
  asset:choice(...assetNames),label:text,displayText:text,state:choice('idle','active'),color:choice('accent','secondary','warm','mist'),style:choice('energy','data','neutral'),
  shade: token, strokeToken:token,strokeWidth:number,hollow:{type:'boolean'},text, symbol: choice('input', 'search', 'result'), from: text, to: text, parentId: text,
  plane: choice('far', 'near'), opacity: number, x: number, y: number, d: text
}, ['id', 'kind']);
const beat = object({
  id: text, targetId: text, cue: object({ blockId: text, phrase: text, occurrence: { type: 'integer' } }),
  durationMs: { type: 'integer' }, preset: choice('focus', 'flow', 'stagger','trace','activate'),
  direction: choice('up', 'down', 'left', 'right'), distance: { type: 'integer' },
  stagger: flags, fade: flags
}, ['id', 'targetId', 'cue', 'durationMs', 'preset']);
export const storyboardSchema = object({
  title: text, objective: text,
  scenes: array(object({
    id: text, purpose: text, estimatedSeconds: { type: 'integer'},
    artDirection: choice('coastal', 'signal'), narration: array(object({ id: text, text }), 1, 1),
    composition: object({
      layout: choice('hook', 'split', 'detail'), arrangement:choice('hero','pair','journey','detail'),headline: array(text, 2, 1), tone: choice('light', 'dark'),
      camera: choice('push'), transition: choice('wipe'), beats: array(beat, 3, 1)
    }, ['layout', 'headline', 'beats']),
    visual: object({
      mode: choice('component', 'vector'), component: choice('ProcessFlow'),
      viewBox: array(number, 4, 4), objects: array(shape, 40, 2)
    }, ['mode', 'objects'])
  }), 5, 3)
});

const usageSchema = z.object({
  promptTokenCount: count.optional(), candidatesTokenCount: count.optional(), thoughtsTokenCount: count.optional(),
  cachedContentTokenCount: count.optional(), totalTokenCount: count.optional()
});
export const geminiResponse = z.object({
  modelVersion: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/).optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  usageMetadata: usageSchema.optional(),
  candidates: z.array(z.object({
    finishReason: z.string().optional(),
    content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }).optional()
  })).optional()
});

const generationTimeout = z.number().int().min(1000).max(300000);
const defaultGenerationTimeoutMs = 300000;
export type GeminiDiagnostic = ProviderRequestDiagnostic;
export class GeminiRequestError extends ProviderRequestError {
  constructor(message: string, diagnostic: GeminiDiagnostic) {
    super('Gemini', message, diagnostic);
  }
}

export function geminiTimeoutMs(value?: string) {
  const result = generationTimeout.safeParse(value?.trim() ? Number(value) : defaultGenerationTimeoutMs);
  if (!result.success) throw Error('GEMINI_REQUEST_TIMEOUT_MS must be an integer from 1000 to 300000.');
  return result.data;
}

export function geminiProvider(model: z.infer<typeof geminiModel>, key: string, fetcher = fetch,
  generationTimeoutMs = defaultGenerationTimeoutMs) {
  async function request(suffix = '', body?: object, includeErrorDetail = true) {
    const method = body ? 'POST' : 'GET';
    const timeoutMs = body ? generationTimeout.parse(generationTimeoutMs) : 15000;
    const signal = AbortSignal.timeout(timeoutMs);
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    function failure(error: unknown, phase: 'before response headers' | 'while reading the response body', status?: number): never {
      const code = safeTransportCode(error);
      const timedOut = signal.aborted || code === 'ETIMEDOUT' || Boolean(code?.endsWith('_TIMEOUT'));
      const detail = timedOut ? 'timed out' : 'transport failed';
      const elapsedMs = elapsed();
      throw new GeminiRequestError('Gemini ' + method + ' ' + detail + ' ' + phase + ' after ' + elapsedMs +
        ' ms (deadline ' + timeoutMs + ' ms)' + (code ? ' [' + code + ']' : '') + '. It was not automatically retried.',
      { kind: 'transport', phase, elapsedMs, timeoutMs, timedOut, status, transportCode: code });
    }
    let response: Response;
    try {
      response = await fetcher(endpoint + model + suffix, {
        method, redirect: 'error', signal,
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      });
    } catch (error) {
      failure(error, 'before response headers');
    }
    if (!response.ok) {
      let detail = '';
      // F08 persists only allowlisted diagnostic metadata. Preserve the existing
      // prototype's reviewed, key-redacted report behavior for its CLI callers.
      if (includeErrorDetail) {
        try {
          const payload = await response.json();
          const message = payload?.error?.message;

          if (typeof message === 'string') {
            detail = message.split(key).join('[REDACTED]').slice(0, 2000);
          }
        } catch {
          // Keep the HTTP status if error details are unavailable.
        }
      } else {
        void response.body?.cancel().catch(() => undefined);
      }
      const elapsedMs = elapsed();
      throw new GeminiRequestError(
        'Gemini ' + method +
        ' returned HTTP ' + response.status +
        ' after ' + elapsedMs + ' ms.' +
        (detail ? ' Details: ' + detail : ''),
        { kind: 'http', status: response.status, elapsedMs }
      );
    } try {
      const raw = await response.text();
      if (Buffer.byteLength(raw) <= 512000) return raw;
    } catch (error) {
      failure(error, 'while reading the response body', response.status);
    }
    throw new GeminiRequestError('Gemini response exceeded the local size limit.',
      { kind: 'response-size', status: response.status, elapsedMs: elapsed() });
  }
  return {
    async checkModel() {
      const schema = z.object({ name: z.literal('models/' + model), supportedGenerationMethods: z.array(z.string()) });
      const result = schema.parse(JSON.parse(await request()));
      if (!result.supportedGenerationMethods.includes('generateContent')) throw Error('Gemini model does not support generateContent.');
    },
    // Shared structured-output transport; each caller supplies its own bounded schema.
    generateStructured(prompt: string, responseJsonSchema: object, maxOutputTokens: number, systemInstruction?: string) {
      return request(':generateContent', {
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          // Gemini 3 models default to one candidate and do not support selecting a candidate count.
          maxOutputTokens, thinkingConfig: { thinkingLevel: 'LOW' },
          responseMimeType: 'application/json', responseJsonSchema
        }
      }, false);
    },
    generate(prompt: string) {
      return request(':generateContent', {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          candidateCount: 1, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'LOW' },
          responseMimeType: 'application/json', responseJsonSchema: storyboardSchema
        }
      });
    }
  };
}
