import {placeSemantics} from '../visuals/semantic.ts';
import {vectorObject} from '../visuals/vector.ts';
import {composition, phraseAnchor as anchor} from '../visuals/motion.ts';
import { z } from 'zod';
import { id, version, words } from './common.ts';
import { captionPreset, targetSeconds, voicePreset } from './input-options.ts';

export const inputSchema = z.object({
  schemaVersion: version, topic: words(2000), notes: words(20000).optional(), script: words(20000).optional(),
  category: z.enum(['educational', 'interesting-facts', 'motivational', 'storytelling']), audience: words(500).optional(),
  targetSeconds, voicePreset, theme: z.enum(['clean', 'dark', 'vibrant']), captionPreset
}).strict();
const label = z.object({
  id, kind: z.literal('label'), text: words(160),
  symbol: z.enum(['input', 'search', 'result']).optional()
}).strict();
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
    objects: z.array(vectorObject).min(1).max(60)
  }).strict()
]);
const sceneFields = z.object({
  id, artDirection:z.enum(['coastal','signal']).optional(), purpose: words(500), estimatedSeconds: z.number().positive().max(90),
  composition: composition.optional(),
  narration: z.array(z.object({ id, text: words(2000) }).strict()).min(1).max(40),
  pronunciation: z.array(z.object({ cue: anchor, spoken: words(500) }).strict()).max(100),
  visual, events: z.array(z.object({
    id, targetId: id, action: z.enum(['reveal', 'highlight', 'hide','translate','pulse','draw','turn']), cue: anchor,
    cycles:z.number().int().min(1).max(4).optional(),
    to:z.object({x:z.number().min(-1000).max(1000),y:z.number().min(-1000).max(1000)}).strict().optional(),
    offsetMs: z.number().int().min(-2000).max(2000), durationMs: z.number().int().positive().max(5000)
  }).strict()).max(120),
  sourceRefs: z.array(id).max(60)
}).strict();

function validateScene(s: z.infer<typeof sceneFields>, ctx: z.RefinementCtx, editing: boolean) {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  const beats = s.composition?.beats ?? [];
  const ids = [...s.narration, ...s.visual.objects, ...s.events, ...beats].map(x => x.id);
  if (new Set(ids).size !== ids.length) issue('Duplicate scene-local identifier');
  if(s.visual.mode==='vector'){
    const objects=s.visual.objects;
    const subjects=objects.filter(o=>o.kind==='semantic');
    const connections=objects.filter(o=>o.kind==='connector');
    if(subjects.length||connections.length||s.composition?.arrangement){
      if(!s.composition?.arrangement)issue('Semantic objects require an arrangement');
      else {try{placeSemantics(subjects,s.composition.arrangement);}catch(e){issue((e as Error).message);}}
      const subjectIds=new Set(subjects.map(o=>o.id));
      if(connections.length>6||connections.some(o=>o.from===o.to||!subjectIds.has(o.from)||!subjectIds.has(o.to)))issue('Invalid semantic connection');
    }
    for(const obj of objects){
      if(obj.kind==='group' && obj.plane && (obj.parentId || !s.composition)) issue('Depth planes require a portrait root group');
      if(obj.kind==='semantic'){if(obj.displayText&&!['computer','smartphone'].includes(obj.asset))issue('Display text requires a screen asset');continue;}
      if(obj.kind==='connector')continue;
      if('hollow' in obj&&obj.hollow&&(!obj.strokeToken||!obj.strokeWidth))issue('Hollow shape requires an explicit stroke');
      if('strokeWidth' in obj&&Boolean(obj.strokeWidth)!==Boolean(obj.strokeToken))issue('Stroke token and width must be supplied together');
      let parent=obj.parentId,depth=0;
      while(parent){
        const group=objects.find(o=>o.id===parent);
        if(group?.kind!=='group'||++depth>4){issue('Invalid group hierarchy');break;}
        parent=group.parentId;
      }
    }
  }
  for(const e of s.events)if((e.action==='translate')!==Boolean(e.to) || (e.action==='translate' && s.visual.mode!=='vector'))issue('Invalid translation');
  for(const e of s.events){
    if(e.cycles!==undefined && e.action!=='pulse')issue('Repeat count requires pulse');
    if(e.action==='draw' && !s.visual.objects.some(o=>o.id===e.targetId && (o.kind==='path'||o.kind==='line'||o.kind==='arrow')))issue('Draw requires a connection or path');
  }
  const targets = new Set(s.visual.objects.map(x => x.id));
  for (const obj of s.visual.objects) if (obj.kind === 'arrow' && (!targets.has(obj.from) || !targets.has(obj.to) || obj.from === obj.to)) issue('Invalid arrow endpoint');
  for (const event of s.events) if (!targets.has(event.targetId)) issue('Unknown event target');
  if (s.composition && s.visual.mode === 'component') {
    if(s.composition.arrangement)issue('Semantic arrangement requires vector mode');
    const labels = s.visual.objects.filter(o => o.kind === 'label');
    const labelIds = new Set(labels.map(o => o.id));
    if (s.visual.component !== 'ProcessFlow' || labels.length < 2 || labels.length > 4 ||
        labels.some(o => o.text.length > 24) ||
        s.visual.objects.some(o => o.kind === 'arrow' && (!labelIds.has(o.from) || !labelIds.has(o.to)))) {
      issue('Portrait ProcessFlow requires two to four short labels and valid connections');
    }
    if (beats.some(b => b.preset !== 'focus' || !labelIds.has(b.targetId))) issue('Portrait ProcessFlow motion requires a focus beat on a label');
  }
  for (const beat of beats) {
    if (!targets.has(beat.targetId)) issue('Unknown motion target');
    if(beat.preset==='trace' && !s.visual.objects.some(o=>o.id===beat.targetId&&o.kind==='connector'))issue('Trace requires a semantic connector');
    if(beat.preset==='activate' && !s.visual.objects.some(o=>o.id===beat.targetId&&o.kind==='semantic'))issue('Activate requires a semantic object');
    if (beat.preset === 'stagger' || (beat.preset === 'flow' && beat.stagger)) {
      const children = s.visual.mode === 'vector' ? s.visual.objects.filter(o => 'parentId' in o && o.parentId === beat.targetId) : [];
      if (children.length < 2) issue('Stagger requires a vector group with at least two children');
    }
  }
  for (const { cue } of [...s.events, ...s.pronunciation, ...beats]) {
    const block = s.narration.find(b => b.id === cue.blockId);
    if (!block || (!editing && block.text.split(cue.phrase).length - 1 < cue.occurrence)) issue('Unresolved phrase occurrence');
  }
}
export const sceneSchema = sceneFields.superRefine((s, ctx) => validateScene(s, ctx, false));
export const draftSchema = z.object({
  schemaVersion: version, title: words(300), objective: words(1000), input: inputSchema,
  sources: z.array(z.object({ id, note: words(2000) }).strict()).max(60), scenes: z.array(sceneSchema).min(1).max(12),
  warnings: z.array(words(500)).max(30)
}).strict();
// A working copy can retain a dangling phrase while narration is being edited.
// Its block, target, geometry and source references must still be valid.
function validateReferences(p: z.infer<typeof draftSchema>, ctx: z.RefinementCtx) {
  const sources = new Set(p.sources.map(s => s.id));
  if (sources.size !== p.sources.length || new Set(p.scenes.map(s => s.id)).size !== p.scenes.length)
    ctx.addIssue({ code: 'custom', message: 'Duplicate source or scene ID' });
  if (p.scenes.some(s => s.sourceRefs.some(ref => !sources.has(ref))))
    ctx.addIssue({ code: 'custom', message: 'Invalid lineage or source reference' });
}
export const workingPlanSchema = draftSchema.extend({
  scenes: z.array(sceneFields.superRefine((s, ctx) => validateScene(s, ctx, true))).min(1).max(12)
}).superRefine(validateReferences);
export const planSchema = draftSchema.extend({ ownerId: id, projectId: id, versionId: id, parentVersionId: id.nullable() })
  .superRefine((p, ctx) => {
    validateReferences(p, ctx);
    if (p.parentVersionId === p.versionId)
      ctx.addIssue({ code: 'custom', message: 'Invalid lineage or source reference' });
  });
export type InputConfig = z.infer<typeof inputSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type StoryboardPlan = z.infer<typeof planSchema>;
