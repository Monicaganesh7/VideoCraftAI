import type { Scene } from '../contracts/plan.ts';
import { alignmentSchema, type CharacterAlignment } from '../providers/elevenlabs.ts';

export function phraseOffset(text:string,phrase:string,occurrence:number){
  let offset=-phrase.length;
  for(let i=0;i<occurrence;i++){
    offset=text.indexOf(phrase,offset+phrase.length);
    if(offset<0)throw Error('Unresolved narration phrase');
  }
  return offset;
}
export type SpeechUnit={block:string;text:string;offset:number;spokenStart:number;spokenEnd:number};
export function speechInput(scene:Scene){
  let text='';
  const units:SpeechUnit[]=[];
  for(const block of scene.narration){
    if(text)text+=' ';
    const edits=scene.pronunciation.filter(p=>p.cue.blockId===block.id).map(p=>{
      const start=phraseOffset(block.text,p.cue.phrase,p.cue.occurrence);
      return {start,end:start+p.cue.phrase.length,spoken:p.spoken};
    }).sort((a,b)=>a.start-b.start);
    let cursor=0;
    function unchanged(end:number){
      const fragment=block.text.slice(cursor,end),base=text.length;
      text+=fragment;
      for(const m of fragment.matchAll(/\S+/gu)){
        units.push({block:block.id,text:m[0],offset:cursor+m.index,spokenStart:base+m.index,spokenEnd:base+m.index+m[0].length});
      }
      cursor=end;
    }
    for(const edit of edits){
      if(edit.start<cursor || (edit.start>0 && !/\s/u.test(block.text[edit.start-1])) ||
        (edit.end<block.text.length&&!/\s/u.test(block.text[edit.end])))throw Error('Pronunciation mappings must cover nonoverlapping complete words');
      unchanged(edit.start);
      units.push({block:block.id,text:block.text.slice(edit.start,edit.end),offset:edit.start,spokenStart:text.length,spokenEnd:text.length+edit.spoken.length});
      text+=edit.spoken;cursor=edit.end;
    }
    unchanged(block.text.length);
  }
  if(!units.length||text.length>10000)throw Error('Invalid scene speech length');
  return {text,units};
}
export function alignedWords(scene:Scene, original:CharacterAlignment|null|undefined, normalized:CharacterAlignment|null|undefined, decodedSeconds:number){
  const input=speechInput(scene);
  for(const a of [original,normalized]){
    if(!a)continue;
    alignmentSchema.parse(a);
    if(a.character_end_times_seconds.some(t=>t>decodedSeconds+.025))throw Error('Alignment exceeds decoded audio duration');
  }
  const alignment=[original,normalized].find(a=>a?.characters.join('')===input.text);
  if(!alignment)throw Error('Alignment text cannot be mapped to approved speech');
  let offset=0;
  const chars=alignment.characters.map((char,i)=>{
    const begin=offset;offset+=char.length;
    return {begin,end:offset,start:alignment.character_start_times_seconds[i],finish:Math.min(decodedSeconds,alignment.character_end_times_seconds[i])};
  });
  return input.units.map(unit=>{
    const matches=chars.filter(c=>c.begin<unit.spokenEnd&&c.end>unit.spokenStart);
    if(!matches.length||matches[0].begin!==unit.spokenStart||matches.at(-1)!.end!==unit.spokenEnd)throw Error('Ambiguous alignment boundary');
    const start=matches[0].start,end=matches.at(-1)!.finish;
    if(end<=start)throw Error('Missing aligned speech interval');
    return {...unit,start,end};
  });
}
