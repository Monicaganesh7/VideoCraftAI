import { z } from 'zod';
import {arrangement} from './semantic.ts';
import { id, words } from '../contracts/common.ts';

export const phraseAnchor = z.object({
  blockId: id, phrase: words(500), occurrence: z.number().int().positive().max(2000)
}).strict();

const beat = z.object({
  id, targetId: id, cue: phraseAnchor,
  durationMs: z.number().int().min(200).max(4000)
}).strict();

export const composition = z.object({
  layout: z.enum(['hook', 'split', 'detail']),
  arrangement:arrangement.optional(),
  headline: z.array(z.string().trim().min(1).max(19).regex(/^[^\r\n\t]+$/)).min(1).max(2),
  tone: z.enum(['light', 'dark']).optional(),
  camera: z.literal('push').optional(),
  transition: z.literal('wipe').optional(),
  beats: z.array(z.discriminatedUnion('preset', [
    beat.extend({ preset: z.literal('stagger') }),
    beat.extend({ preset: z.literal('focus') }),
    beat.extend({ preset: z.literal('trace') }),
    beat.extend({ preset: z.literal('activate') }),
    beat.extend({
      preset: z.literal('flow'),
      direction: z.enum(['up', 'down', 'left', 'right']),
      distance: z.number().int().min(24).max(650),
      stagger: z.literal(true).optional(),
      fade: z.literal(true).optional()
    })
  ])).max(8)
}).strict();

type Beat = z.infer<typeof composition>['beats'][number];
export type MotionBeat = Beat & { start: number; end: number; targets: string[] };

export function smooth(t: number) {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
}

export function wipeProgress(frame: number, start: number, end: number) {
  const frames = Math.min(12, Math.floor((end - start) / 3));
  return frames < 2 ? 1 : smooth((frame - start) / (frames - 1));
}

export function motionAt(id: string, beats: MotionBeat[], frame: number) {
  let x = 0, y = 0, opacity = 1, scale = 1, emphasis = 0, trace = 0, active = 0;
  for (const beat of beats) {
    const index = beat.targets.indexOf(id);
    if (index < 0) continue;
    const span = beat.end - beat.start - 1;
    const spread = beat.targets.length > 1 ? Math.floor(span * .32) : 0;
    const delay = spread ? Math.floor(spread * index / (beat.targets.length - 1)) : 0;
    const time = (frame - beat.start - delay) / (span - spread);
    const progress = smooth(time);
    if (beat.preset === 'focus') {
      const envelope = smooth(time / .36) * (1 - smooth((time - .56) / .44));
      emphasis = Math.max(emphasis, envelope);
      scale *= 1 + envelope * .06;
    } else if (beat.preset === 'trace') {
      trace = Math.max(trace, progress);
      emphasis = Math.max(emphasis, smooth(time/.2)*(1-smooth((time-.8)/.2)));
    } else if (beat.preset === 'activate') {
      active = Math.max(active,progress);
      // Every subject responds, including illustrations without a built-in state change.
      const pulse = Math.sin(Math.PI * progress) ** 2;
      scale *= 1 + pulse * .08;
      emphasis = Math.max(emphasis, pulse);
    } else if (beat.preset === 'stagger') {
      opacity *= progress;
      y += 22 * (1 - progress);
    } else {
      // A short pullback leads into the main travel, with zero speed at both endpoints.
      const anticipation = beat.stagger ? 0 : .045;
      const travel = beat.distance * (anticipation
        ? (1 + anticipation) * smooth((time - .14) / .86) - anticipation * smooth(time / .14)
        : progress);
      const direction = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[beat.direction];
      x += direction[0] * travel;
      y += direction[1] * travel;
      opacity *= smooth(time / .18) * (beat.fade ? 1 - smooth((time - .78) / .22) : 1);
    }
  }
  return { x, y, opacity, scale, emphasis, trace, active };
}
