import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixture, planFixture, checked } from './fixture.ts';
import { engineKey } from './engine-key.ts';
import { compileSynthetic } from '../timing/synthetic.ts';
import { planSchema, type StoryboardPlan } from '../contracts/plan.ts';
import { withRun } from '../storage/local.ts';

export async function stills(root: string, name: string) {
  const review = await planFixture(root, name);
  const plan = await fixture(name);
  return renderPreviews(root,plan,review,'Fixture');
}

export async function stillsForRun(root:string,run:string) {
  const scope=run.split('/');
  if(scope[0]!=='local')throw Error('Expected local run');
  const {plan,review,mode}=await withRun(root,scope,async store=>{
    const {m,planHash}=await checked(store,scope);
    return {plan:planSchema.parse(JSON.parse((await store.read('plan.json')).toString())),review:{run,planHash,state:m.state},mode:m.config.mode};
  });
  return renderPreviews(root,plan,review,mode!=='fixture'?'GeminiStoryboard':'Fixture');
}

async function renderPreviews(root:string,plan:StoryboardPlan,review:Awaited<ReturnType<typeof planFixture>>,compositionId:string){
  const name=plan.projectId;
  const timeline = compileSynthetic(plan);
  const fingerprint = await engineKey(review.planHash);
  const scope = ['local', name, 'review-' + fingerprint.slice(0, 40)];
  const samples = new Map<string, number>();
  for (const [index, track] of timeline.scenes.entries()) {
    const scene = plan.scenes[index];
    const defaultFrame = Math.max(
      track.start + Math.floor((track.end - track.start) * .53),
      ...track.events.filter(e => e.action === 'reveal').map(e => e.end - 1)
    );
    const featuredBeat = track.beats?.reduce<(typeof track.beats)[number] | undefined>((longest, beat) =>
      !longest || beat.durationMs >= longest.durationMs ? beat : longest, undefined);
    const representative = !featuredBeat ? defaultFrame : featuredBeat.preset === 'stagger'
      ? featuredBeat.end - 1 : Math.floor((featuredBeat.start + featuredBeat.end) / 2);
    samples.set('scene-' + (index + 1), representative);
    if (scene.composition) {
      samples.set('frame-' + track.start, track.start);
      samples.set('frame-' + (track.end - 1), track.end - 1);
      if (scene.composition.transition && plan.scenes[index - 1]?.composition) {
        const span = Math.min(12, Math.floor((track.end - track.start) / 3));
        if (span >= 2) {
          const middle = track.start + Math.floor(span / 2);
          const settled = track.start + span - 1;
          samples.set('frame-' + middle, middle);
          samples.set('frame-' + settled, settled);
        }
      }
    }
  }
  return withRun(root, scope, async store => {
    const temp = await mkdtemp(path.join(tmpdir(), 'videocraft-stills-'));
    try {
      const serveUrl = await bundle({ entryPoint: path.resolve(compositionId==='GeminiStoryboard'?'src/video/gemini.tsx':'src/video/index.tsx'), outDir: path.join(temp, 'bundle'), enableCaching: false });
      const options = {
        serveUrl, inputProps: { plan }, logLevel: 'error' as const,
        browserExecutable: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
      };
      const composition = await selectComposition({ ...options, id: compositionId });
      for (const [fileName, frame] of samples) {
        const file = path.join(temp, 'scene.png');
        await renderStill({ ...options, composition, frame, output: file, imageFormat: 'png' });
        await store.write('preview-frames/' + fileName + '.png', await readFile(file));
      }
      return { ...review, fingerprint, previews: path.join(root, ...scope, 'preview-frames'), samples: Object.fromEntries(samples) };
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
}
