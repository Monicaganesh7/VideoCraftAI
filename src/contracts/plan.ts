import { z } from 'zod';
import { id, version, words } from './common.ts';

export const inputSchema = z.object({
  schemaVersion: version, topic: words(2000), notes: words(20000).optional(), script: words(20000).optional(),
  category: z.enum(['educational', 'interesting-facts', 'motivational', 'storytelling']), audience: words(500).optional(),
  targetSeconds: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  voicePreset: z.enum(['indian-english-male', 'indian-english-female']),
  theme: z.enum(['clean', 'dark', 'vibrant']), captionPreset: z.enum(['minimal', 'bold', 'highlighted'])
}).strict();
const label = z.object({ id, kind: z.literal('label'), text: words(160) }).strict();
const arrow = z.object({ id, kind: z.literal('arrow'), from: id, to: id }).strict();
const coordinate = z.number().finite().min(0).max(1000);
const circle = z.object({
  id, kind: z.literal('circle'), cx: coordinate, cy: coordinate, r: coordinate.positive(),
  fillToken: z.enum(['accent', 'secondary'])
}).strict();
const visual = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('component'), component: z.enum(['AnimatedTitle', 'ProcessFlow', 'LabeledDiagram', 'Summary', 'Comparison', 'StepSequence']),
    objects: z.array(z.discriminatedUnion('kind', [label, arrow])).min(1).max(60)
  }).strict(),
  z.object({
    mode: z.literal('vector'), viewBox: z.tuple([z.literal(0), z.literal(0), z.literal(1000), z.literal(1000)]),
    objects: z.array(z.discriminatedUnion('kind', [circle, label])).min(1).max(60)
  }).strict()
]);
const anchor = z.object({ blockId: id, phrase: words(500), occurrence: z.number().int().positive().max(2000) }).strict();
export const sceneSchema = z.object({
  id, purpose: words(500), estimatedSeconds: z.number().positive().max(90),
  narration: z.array(z.object({ id, text: words(2000) }).strict()).min(1).max(40),
  pronunciation: z.array(z.object({ cue: anchor, spoken: words(500) }).strict()).max(100),
  visual, events: z.array(z.object({
    id, targetId: id, action: z.enum(['reveal', 'highlight', 'hide']), cue: anchor,
    offsetMs: z.number().int().min(-2000).max(2000), durationMs: z.number().int().positive().max(5000)
  }).strict()).max(120),
  sourceRefs: z.array(id).max(60)
}).strict().superRefine((s, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  const ids = [...s.narration, ...s.visual.objects, ...s.events].map(x => x.id);
  if (new Set(ids).size !== ids.length) issue('Duplicate scene-local identifier');
  const targets = new Set(s.visual.objects.map(x => x.id));
  for (const obj of s.visual.objects) if (obj.kind === 'arrow' && (!targets.has(obj.from) || !targets.has(obj.to) || obj.from === obj.to)) issue('Invalid arrow endpoint');
  for (const event of s.events) if (!targets.has(event.targetId)) issue('Unknown event target');
  for (const { cue } of [...s.events, ...s.pronunciation]) {
    const block = s.narration.find(b => b.id === cue.blockId);
    if (!block || block.text.split(cue.phrase).length - 1 < cue.occurrence) issue('Unresolved phrase occurrence');
  }
});
export const draftSchema = z.object({
  schemaVersion: version, title: words(300), objective: words(1000), input: inputSchema,
  sources: z.array(z.object({ id, note: words(2000) }).strict()).max(60), scenes: z.array(sceneSchema).min(1).max(12),
  warnings: z.array(words(500)).max(30)
}).strict();
export const planSchema = draftSchema.extend({ ownerId: id, projectId: id, versionId: id, parentVersionId: id.nullable() })
  .superRefine((p, ctx) => {
    const sources = new Set(p.sources.map(s => s.id));
    if (sources.size !== p.sources.length || new Set(p.scenes.map(s => s.id)).size !== p.scenes.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate source or scene ID' });
    if (p.parentVersionId === p.versionId || p.scenes.some(s => s.sourceRefs.some(ref => !sources.has(ref))))
      ctx.addIssue({ code: 'custom', message: 'Invalid lineage or source reference' });
  });
export type InputConfig = z.infer<typeof inputSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type StoryboardPlan = z.infer<typeof planSchema>;
