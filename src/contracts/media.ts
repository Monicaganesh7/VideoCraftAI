import { z } from 'zod';
import { version, id, digest, artifact, count, seconds, words } from './common.ts';

const interval = z.object({ text: words(2000), start: seconds, end: seconds }).strict()
  .refine(i => i.end >= i.start, 'Reversed interval');
const alignment = z.array(interval).min(1).max(20000);
export const speechSchema = z.object({
  schemaVersion: version, sceneId: id, inputHash: digest,
  voiceId: words(150), modelId: words(150), settings: z.object({ stability: z.number().min(0).max(1), similarityBoost: z.number().min(0).max(1) }).strict(),
  audio: artifact, decodedSeconds: seconds.positive(), originalAlignment: alignment.optional(), normalizedAlignment: alignment.optional()
}).strict().superRefine((s, ctx) => {
  if (s.audio.path !== 'audio/' + s.sceneId + '.mp3') ctx.addIssue({ code: 'custom', message: 'Wrong scene audio' });
  for (const a of [s.originalAlignment, s.normalizedAlignment]) if (a?.some((v, i) => v.end > s.decodedSeconds || (i > 0 && v.start < a[i - 1].start)))
    ctx.addIssue({ code: 'custom', message: 'Alignment outside decoded speech or out of order' });
});
const frameRange = z.object({ startFrame: count, endFrame: count });
const sceneFrames = frameRange.extend({
  sceneId: id, audio: artifact, words: z.array(frameRange.extend({ text: words(500) }).strict()),
  captions: z.array(frameRange.extend({ text: words(500) }).strict()), events: z.array(frameRange.extend({ eventId: id, targetId: id }).strict())
}).strict();
export const timelineSchema = z.object({
  schemaVersion: version, planHash: digest, fps: z.literal(30), width: z.literal(1080), height: z.literal(1920),
  totalFrames: count.positive().max(2700), scenes: z.array(sceneFrames).min(1).max(12),
  compilerVersion: words(80), componentVersion: words(80), fontVersion: words(80)
}).strict().superRefine((t, ctx) => {
  let next = 0;
  for (const s of t.scenes) {
    const spans = [...s.words, ...s.captions, ...s.events];
    if (s.startFrame !== next || s.endFrame <= next || s.audio.path !== 'audio/' + s.sceneId + '.mp3' ||
      spans.some(i => i.startFrame < s.startFrame || i.endFrame > s.endFrame || i.startFrame >= i.endFrame))
      ctx.addIssue({ code: 'custom', message: 'Invalid scene bounds or audio reference' });
    next = s.endFrame;
  }
  if (next !== t.totalFrames || new Set(t.scenes.map(s => s.sceneId)).size !== t.scenes.length)
    ctx.addIssue({ code: 'custom', message: 'Invalid scene sequence' });
});
export const renderSchema = z.object({
  schemaVersion: version, timelineHash: digest, dependencyHash: digest, mp4: artifact,
  mediaProbe: z.object({
    width: count.positive(), height: count.positive(), fps: seconds.positive(), durationSeconds: seconds.positive(),
    videoCodec: words(50), audioCodec: words(50)
  }).strict(),
  settings: z.object({ videoCodec: z.literal('h264'), audioCodec: z.literal('aac'), fps: z.literal(30), width: z.literal(1080), height: z.literal(1920) }).strict(),
  validationReport: z.object({ passed: z.boolean(), issues: z.array(words(300)) }).strict()
}).strict().refine(r => r.mp4.path === 'output.mp4', 'Expected an MP4 reference');
export type SpeechArtifact = z.infer<typeof speechSchema>;
export type CompiledTimeline = z.infer<typeof timelineSchema>;
export type RenderArtifact = z.infer<typeof renderSchema>;
