import { z } from 'zod';
import { inputSchema } from '../contracts/plan.ts';
import { timestamp } from '../contracts/common.ts';
import { groqModel, groqProvider, groqResponse } from '../providers/groq.ts';
import { defaultInput, storyboardPrompt, validate, issues } from './gemini.ts';
import { withRun } from '../storage/local.ts';
import { canonical, key } from './hash.ts';
import { savePlan } from './fixture.ts';

export async function planGroq(root: string, confirmed: boolean, custom: { topic: string; notes?: string }, env = process.env, fetcher = fetch) {
  const input = inputSchema.parse({ ...defaultInput, ...custom });
  const project = 'groq-topic-' + key(input).slice(0, 32);
  const experiment = ['local', project, 'groq-p23'];
  const record = z.object({ model: groqModel, startedAt: timestamp }).strict();
  return withRun(root, experiment, async store => {
    let providerCalls = 0;
    if (!await store.exists('groq-request.json')) {
      if (!confirmed) throw Error('Groq generation requires explicit Free Tier authorization');
      const apiKey = env.GROQ_API_KEY?.trim();
      if (!apiKey) throw Error('GROQ_API_KEY is missing');
      const model = groqModel.parse(env.GROQ_MODEL?.trim());
      const provider = groqProvider(model, apiKey, fetcher);
      const metadata = await provider.checkModel();
      await store.write('groq-model.json', canonical(metadata));
      await store.write('groq-request.json', canonical({ model, startedAt: new Date().toISOString() }));
      providerCalls++;
      try { await store.write('groq-response.json', await provider.generate(storyboardPrompt(input))); }
      catch (error) {
        await store.write('groq-report.json', canonical({ model, generationRequests: 1, validation: issues(error) }));
        throw error;
      }
    }
    if (!await store.exists('groq-response.json')) throw Error('Groq request budget exhausted; no saved response');
    const request = record.parse(JSON.parse((await store.read('groq-request.json')).toString()));
    const raw = (await store.read('groq-response.json')).toString();
    let usage: z.infer<typeof groqResponse>['usage'];
    let validated: ReturnType<typeof validate>;
    try {
      const envelope = groqResponse.parse(JSON.parse(raw));
      usage = envelope.usage;
      const choice = envelope.choices[0];
      if (choice.finish_reason !== 'stop' || !choice.message.content) throw Error('Groq generation incomplete: ' + choice.finish_reason);
      validated = validate(choice.message.content, input, project, 'Groq');
    } catch (error) {
      if (!await store.exists('groq-report.json')) await store.write('groq-report.json', canonical({ model: request.model, generationRequests: 1, usage: usage ?? null, validation: issues(error) }));
      throw Error('Groq validation failed; request budget exhausted. ' + issues(error));
    }
    const { plan, changes } = validated;
    const report = { model: request.model, generationRequests: 1, usage: usage ?? null, validation: 'passed', normalization: { version: 1, changes } };
    const reportText = canonical(report);
    if (!await store.exists('groq-report.json')) await store.write('groq-report.json', reportText);
    const { ownerId, projectId, versionId, parentVersionId, ...draft } = plan;
    const review = await savePlan(root, plan, { mode: 'groq', model: request.model, draftHash: key(draft), node: process.version }, request.startedAt, {
      'groq-response.json': raw, 'groq-report.json': reportText, 'studio-props.json': canonical({ plan })
    });
    return { ...review, ...report, providerCalls, experiment: experiment.join('/') };
  });
}
