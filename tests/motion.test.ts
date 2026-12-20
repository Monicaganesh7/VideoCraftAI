import test from 'node:test';
import assert from 'node:assert/strict';
import { planSchema, sceneSchema } from '../src/contracts/plan.ts';
import { fixture } from '../src/pipeline/fixture.ts';
import { compileSynthetic } from '../src/timing/synthetic.ts';
import { motionAt, wipeProgress } from '../src/visuals/motion.ts';

test('P1.2 fixtures preserve narration and compile all editorial beats within the existing timeline', async () => {
  for (const name of ['water-atlas', 'api-exchange']) {
    const original = await fixture(name);
    const revised = await fixture(name + '-p12');
    const timeline = compileSynthetic(revised);
    assert.deepEqual(revised.scenes.map(s => s.narration), original.scenes.map(s => s.narration));
    assert.deepEqual(revised.scenes.map(s => s.composition?.layout), ['hook', 'split', 'detail']);
    assert.equal(timeline.totalFrames, 540);
    for (const scene of timeline.scenes) {
      assert.equal(scene.captions[0].start, scene.start);
      assert.equal(scene.captions.at(-1)?.end, scene.end);
      for (const beat of scene.beats ?? []) {
        assert.ok(beat.start >= scene.start && beat.end <= scene.end);
        assert.equal(beat.start, scene.words.find(w => beat.cue.phrase.startsWith(w.text.replace(/[.!?,]$/, '')))?.start);
      }
    }
  }
});

test('flow and stagger respect child order, land on exact endpoints and are independent of seek order', async () => {
  const plan = await fixture('water-atlas-p12');
  const [opening, cloud] = compileSynthetic(plan).scenes;
  const flow = opening.beats!.find(b => b.preset === 'flow')!;
  const first = flow.targets[0], last = flow.targets.at(-1)!;
  const early = flow.start + 12;
  assert.equal(motionAt(first, [flow], flow.start - 1).opacity, 0);
  const earlyState = motionAt(first, [flow], early);
  assert.ok(earlyState.opacity > 0);
  assert.equal(motionAt(last, [flow], early).opacity, 0);
  const end = motionAt(last, [flow], flow.end - 1);
  assert.equal(end.y, -225);
  assert.equal(end.opacity, 0);
  assert.equal(motionAt(last, [flow], flow.end + 12).y, end.y);
  assert.deepEqual(motionAt(first, [flow], early), earlyState);
  const reveal = cloud.beats!.find(b => b.preset === 'stagger')!;
  const fold = reveal.targets.at(-1)!;
  assert.equal(motionAt(fold, [reveal], reveal.start - 1).opacity, 0);
  assert.equal(motionAt(fold, [reveal], reveal.end - 1).opacity, 1);
  assert.equal(motionAt(fold, [reveal], reveal.end).y, 0);
});

test('focus settles to its rest state and a wipe occupies only the visual boundary', async () => {
  const plan = await fixture('api-exchange-p12');
  const scene = compileSynthetic(plan).scenes[1];
  const focus = scene.beats![0];
  const at = (frame: number) => motionAt(focus.targetId, [focus], frame);
  assert.equal(at(focus.start - 1).scale, 1);
  assert.ok(at(focus.start + 15).scale > 1);
  assert.equal(at(focus.end - 1).scale, 1);
  assert.equal(wipeProgress(scene.start, scene.start, scene.end), 0);
  assert.ok(wipeProgress(scene.start + 6, scene.start, scene.end) > .5);
  assert.equal(wipeProgress(scene.start + 11, scene.start, scene.end), 1);
  assert.equal(wipeProgress(2, 2, 4), 1);
});

test('invalid motion targets, raw style values and overrun cues fail before rendering', async () => {
  const plan = await fixture('water-atlas-p12');
  const scene = plan.scenes[0];
  const composition = scene.composition!;
  const [focus, flow] = composition.beats;
  assert.equal(sceneSchema.safeParse({ ...scene, composition: { ...composition, beats: [{ ...focus, targetId: 'missing' }] } }).success, false);
  assert.equal(sceneSchema.safeParse({ ...scene, composition: { ...composition, beats: [{ ...flow, targetId: 'solar-disc' }] } }).success, false);
  assert.equal(sceneSchema.safeParse({ ...scene, composition: { ...composition, background: 'url(https://example.com/)' } }).success, false);
  const late = { ...focus, durationMs: 4000, cue: { ...focus.cue, phrase: 'air.' } };
  const modified = planSchema.parse({ ...plan, scenes: [{ ...scene, composition: { ...composition, beats: [late] } }, ...plan.scenes.slice(1)] });
  assert.throws(() => compileSynthetic(modified), /Motion beat outside scene/);
});
