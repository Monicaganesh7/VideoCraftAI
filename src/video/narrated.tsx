import {Composition,getInputProps,registerRoot} from 'remotion';
import {planSchema} from '../contracts/plan.ts';
import {Film} from './Film.tsx';
import type {NarratedTimeline} from '../timing/narrated.ts';
function Narrated(){
 const props=getInputProps() as {plan:unknown;narrated:NarratedTimeline};
 const plan=planSchema.parse(props.plan),narrated=props.narrated;
 if(narrated.planHash.length!==64||narrated.scenes.length!==plan.scenes.length)throw Error('Invalid narrated input');
 return <Composition id="NarratedVideo" component={Film} width={1080} height={1920} fps={30}
   durationInFrames={narrated.totalFrames} defaultProps={{plan,narrated}}/>;
}
registerRoot(Narrated);
