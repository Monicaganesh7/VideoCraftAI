import { Composition, getInputProps, registerRoot } from 'remotion';
import { planSchema } from '../contracts/plan.ts';
import { compileSynthetic } from '../timing/synthetic.ts';
import { Film } from './Film.tsx';

function GeminiPreview() {
  const plan = planSchema.parse(getInputProps().plan);
  return <Composition id="GeminiStoryboard" component={Film}
    width={1080} height={1920} fps={30} durationInFrames={compileSynthetic(plan).totalFrames}
    defaultProps={{ plan }}
    calculateMetadata={({ props }) => ({ durationInFrames: compileSynthetic(props.plan).totalFrames })}/>
}

registerRoot(GeminiPreview);
