import {z} from 'zod';
import {planSchema,type StoryboardPlan} from '../contracts/plan.ts';
import {digest,id,version} from '../contracts/common.ts';
import {alignmentSchema} from '../providers/elevenlabs.ts';
import {alignedWords} from './speech.ts';
import {resolveCues,type FrameWord} from './cues.ts';
import {key} from '../pipeline/hash.ts';

export const measuredSpeechSchema=z.object({
  schemaVersion:version,sceneId:id,inputHash:digest,audioHash:digest,decodedSeconds:z.number().positive().max(90),
  origin:z.enum(['elevenlabs','offline-test']),voiceId:z.string().min(1),modelId:z.string().min(1),
  originalAlignment:alignmentSchema.nullable(),normalizedAlignment:alignmentSchema.nullable()
}).strict();
export type MeasuredSpeech=z.infer<typeof measuredSpeechSchema>;
export type Caption={text:string;start:number;end:number;words:FrameWord[]};
export function groupCaptions(words:FrameWord[]){
  const captions:Caption[]=[];
  for(const word of words){
    if(word.text.length>40)throw Error('Caption word exceeds supported layout');
    const last=captions.at(-1);
    if(last && last.text.length+1+word.text.length<=32 && word.start-last.end<=12 && !/[.!?]$/.test(last.text)){
      last.text+=' '+word.text;last.end=word.end;last.words.push(word);
    }else captions.push({text:word.text,start:word.start,end:word.end,words:[word]});
  }
  return captions;
}
export function compileNarrated(input:StoryboardPlan, speech:MeasuredSpeech[]){
  const plan=planSchema.parse(input);
  if(speech.length!==plan.scenes.length)throw Error('Missing scene speech');
  let cursor=0;
  const scenes=plan.scenes.map((scene,i)=>{
    const a=measuredSpeechSchema.parse(speech[i]);
    if(a.sceneId!==scene.id||a.origin!==speech[0].origin)throw Error('Speech identity mismatch');
    const start=cursor,end=start+Math.ceil(a.decodedSeconds*30);
    const words=alignedWords(scene,a.originalAlignment,a.normalizedAlignment,a.decodedSeconds).map(({block,text,offset,start:from,end:to})=>({
      block,text,offset,start:start+Math.floor(from*30),end:Math.min(end,start+Math.ceil(to*30))
    }));
    for(let j=0;j<words.length;j++){
      const w=words[j],next=words[j+1];
      if(next && w.end>next.start){
        if(w.end-next.start>1)throw Error('Overlapping aligned words');
        w.end=next.start;
      }
      if(w.end<=w.start||w.start<start||w.end>end)throw Error('Invalid word frame interval');
    }
    const {events,beats}=resolveCues(scene,words,start,end);
    cursor=end;
    return {sceneId:scene.id,start,end,words,captions:groupCaptions(words),events,beats,audioHash:a.audioHash,
      audio:'audio/'+scene.id+'.mp3',speechSeconds:a.decodedSeconds};
  });
  if(cursor>2700)throw Error('Narration exceeds the 90-second hard maximum');
  const targetFrames=plan.input.targetSeconds*30;
  const inTargetBand=cursor>=targetFrames*.9&&cursor<=targetFrames;
  return {schemaVersion:1 as const,source:speech[0].origin,planHash:key(plan),fps:30 as const,width:1080,height:1920,
    totalFrames:cursor,targetSeconds:plan.input.targetSeconds,inTargetBand,scenes};
}
export type NarratedTimeline=ReturnType<typeof compileNarrated>;
