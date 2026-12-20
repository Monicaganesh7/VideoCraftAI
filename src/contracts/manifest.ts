import { z } from 'zod';
import { version, id, artifact, count, timestamp, digest } from './common.ts';

const progress = z.object({
  status: z.enum(['pending', 'running', 'succeeded', 'failed']), attempts: count,
  startedAt: timestamp.nullable(), finishedAt: timestamp.nullable()
}).strict().refine(p => {
  if (p.status === 'pending') return p.attempts === 0 && p.startedAt === null && p.finishedAt === null;
  if (!p.startedAt || p.attempts === 0) return false;
  if (p.status === 'running') return p.finishedAt === null;
  return p.finishedAt !== null && Date.parse(p.finishedAt) >= Date.parse(p.startedAt);
}, 'Inconsistent stage timing or attempt count');
const node = z.string().regex(/^v24\.\d+\.\d+$/);
export const manifestSchema = z.object({
  schemaVersion: version, runId: id, ownerId: id, projectId: id, versionId: id,
  state: z.enum(['draft', 'awaiting-approval', 'running', 'needs-input', 'failed', 'cancelled', 'ready-for-review', 'approved']),
  stages: z.object({ plan: progress, approve: progress, render:progress.optional() }).strict(),
  scenes: z.array(z.object({ sceneId: id, planStatus: z.literal('validated'), speechStatus: z.literal('pending') }).strict()).min(1).max(12),
  artifacts: z.array(artifact).min(1), errors: z.array(z.object({ stage: id, category: id, correlationId: id }).strict()),
  config: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('fixture'), fixture: id, fixtureHash: digest, node }).strict(),
    z.object({ mode: z.literal('gemini'), model: z.string().regex(/^gemini-[a-z0-9.-]{1,52}$/), draftHash: digest, node }).strict(),
    z.object({ mode: z.literal('groq'), model: z.literal('openai/gpt-oss-120b'), draftHash: digest, node }).strict()
  ])
}).strict().superRefine((m, ctx) => {
  if (m.runId !== m.versionId || new Set(m.artifacts.map(a => a.path)).size !== m.artifacts.length ||
    new Set(m.scenes.map(s => s.sceneId)).size !== m.scenes.length)
    ctx.addIssue({ code: 'custom', message: 'Invalid manifest identifiers' });
  const paths = new Set(m.artifacts.map(a => a.path));
  if (!paths.has('plan.json') || !paths.has('plan-review.html') ||
    (m.config.mode === 'gemini' && (!paths.has('gemini-report.json') || !paths.has('studio-props.json') ||
      (!paths.has('gemini-response-1.json') && !(m.stages.plan.attempts === 2 && paths.has('gemini-response-2.json'))))) ||
    (m.config.mode === 'groq' && (!paths.has('groq-report.json') || !paths.has('groq-response.json') || !paths.has('studio-props.json'))) ||
    ((m.state === 'approved') !== paths.has('approval.json')) ||
    ((m.state === 'approved') !== (m.stages.approve.status === 'succeeded')))
    ctx.addIssue({ code: 'custom', message: 'Inconsistent manifest checkpoint' });
});
export type RunManifest = z.infer<typeof manifestSchema>;
