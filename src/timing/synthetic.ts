import {planSchema,type StoryboardPlan} from '../contracts/plan.ts';
import {resolveCues} from './cues.ts';
export function compileSynthetic(input:StoryboardPlan){
 const plan=planSchema.parse(input);
 if(plan.input.theme!=='clean')throw Error('Unsupported fixture style');
 let cursor=0;
 const scenes=plan.scenes.map(scene=>{
   const start=cursor,end=start+Math.ceil(scene.estimatedSeconds*30);
   const tokens=scene.narration.flatMap(b=>Array.from(b.text.matchAll(/\S+/gu),m=>({block:b.id,text:m[0],offset:m.index})));
   if(end-start<tokens.length || end>2700)throw Error('Synthetic timeline exceeds frame budget');
   const frame=(i:number)=>start+Math.floor(i*(end-start)/tokens.length);
   const words=tokens.map((t,i)=>({...t,start:frame(i),end:frame(i+1)}));
   const captions:{text:string,start:number,end:number}[]=[];
   for(const w of words){
     if(w.text.length>28)throw Error('Caption word exceeds fixture layout');
     const last=captions.at(-1);
     if(last && last.text.length+w.text.length<28 && !/[.!?]$/.test(last.text)){last.text+=' '+w.text;last.end=w.end;}
     else captions.push({text:w.text,start:w.start,end:w.end});
   }
   const {events,beats}=resolveCues(scene,words,start,end);
   cursor=end;return {sceneId:scene.id,start,end,words,captions,events,...(scene.composition ? {beats} : {})};
 });
 return {schemaVersion:1,source:'synthetic-silent-fixture',fps:30,totalFrames:cursor,scenes};
}
