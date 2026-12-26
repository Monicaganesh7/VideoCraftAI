import type {Scene} from '../contracts/plan.ts';
import type {MotionBeat,phraseAnchor} from '../visuals/motion.ts';
import type {z} from 'zod';
import {phraseOffset} from './speech.ts';
export type FrameWord={block:string;text:string;offset:number;start:number;end:number};
export class MotionBeatBoundaryError extends Error {
  readonly beatNumber: number;
  readonly onsetFrame: number;
  readonly endFrame: number;
  readonly sceneFrames: number;

  constructor(beatNumber: number, onsetFrame: number, endFrame: number, sceneFrames: number) {
    super('Motion beat outside scene');
    this.beatNumber = beatNumber;
    this.onsetFrame = onsetFrame;
    this.endFrame = endFrame;
    this.sceneFrames = sceneFrames;
  }
}

export function resolveCues(scene:Scene,words:FrameWord[],start:number,end:number){
   function cueStart(cue: z.infer<typeof phraseAnchor>) {
     const block=scene.narration.find(b=>b.id===cue.blockId)!;
     const pos=phraseOffset(block.text,cue.phrase,cue.occurrence);
     const word=words.find(w=>w.block===block.id && w.offset<pos+cue.phrase.length && w.offset+w.text.length>pos);
     if(!word)throw Error('Unresolved phrase cue');
     return word.start;
   }
   const events=scene.events.map(e=>{
     const cue=cueStart(e.cue);
     const onset=cue+Math.floor(e.offsetMs*.03), finish=cue+Math.ceil((e.offsetMs+e.durationMs)*.03);
     if(onset<start||finish>end||finish<=onset)throw Error('Event outside scene');
     return {...e,start:onset,end:finish};
   });
   const beats: MotionBeat[] = (scene.composition?.beats ?? []).map((beat, index) => {
     const onset = cueStart(beat.cue);
     const finish = onset + Math.ceil(beat.durationMs * 30 / 1000);
     if (onset < start || finish > end)
       throw new MotionBeatBoundaryError(index + 1, onset - start, finish - start, end - start);
     const spread = beat.preset === 'stagger' || (beat.preset === 'flow' && beat.stagger);
     const targets = spread && scene.visual.mode === 'vector'
       ? scene.visual.objects.filter(o => 'parentId' in o && o.parentId === beat.targetId).map(o => o.id)
       : [beat.targetId];
     return { ...beat, start: onset, end: finish, targets };
   });
  return {events,beats};
}
