import { z } from 'zod';
import { type Scene, type StoryboardPlan } from '../contracts/plan.ts';
import { withRun } from '../storage/local.ts';
import { responseSchema, settings } from '../providers/elevenlabs.ts';
import { speechInput,alignedWords,phraseOffset } from '../timing/speech.ts';
import { measuredSpeechSchema,type MeasuredSpeech } from '../timing/narrated.ts';
import { decodedAudioSeconds } from '../validation/audio.ts';
import { key,hash,canonical } from './hash.ts';

export type SpeechSource={origin:'offline-test'|'elevenlabs';voiceId:string;modelId:string;generate:(text:string)=>Promise<string>;beforeRequest?:(characters:number)=>Promise<void>};
export function speechKey(scene:Scene,source:SpeechSource) {
  return key({version:1,input:speechInput(scene),origin:source.origin,voiceId:source.voiceId,modelId:source.modelId,settings,format:'mp3_44100_128'});
}
export async function cachedSpeech(root:string,plan:StoryboardPlan,scene:Scene,source:SpeechSource){
  const inputHash=speechKey(scene,source),scope=[plan.ownerId,plan.projectId,'speech-'+inputHash.slice(0,40)];
  const input=speechInput(scene);
  return withRun(root,scope,async store=>{
    const record=canonical({schemaVersion:1,inputHash,origin:source.origin,voiceId:source.voiceId,modelId:source.modelId,settings});
    let generated=false;
    if(await store.exists('speech-request.json')){
      if((await store.read('speech-request.json')).toString()!==record)throw Error('Speech cache identity mismatch');
      if(!await store.exists('speech-response.json'))throw Error('Speech request outcome unknown. Inspect usage before authorizing recovery.');
    }else{
      if(await store.exists('speech-response.json'))throw Error('Speech cache has no request journal');
      await source.beforeRequest?.(input.text.length);
      await store.write('speech-request.json',record);
      const raw=await source.generate(input.text);
      await store.write('speech-response.json',raw);generated=true;
    }
    const raw=await store.read('speech-response.json');
    const response=responseSchema.parse(JSON.parse(raw.toString()));
    const audio=Buffer.from(response.audio_base64,'base64');
    const decodedSeconds=decodedAudioSeconds(audio);
    const words=alignedWords(scene,response.alignment,response.normalized_alignment,decodedSeconds);
    for(const {cue} of [...scene.events,...(scene.composition?.beats??[])]){
      const block=scene.narration.find(b=>b.id===cue.blockId)!;
      const pos=phraseOffset(block.text,cue.phrase,cue.occurrence);
      if(words.some(w=>w.block===block.id&&w.text.includes(' ')&&pos>w.offset&&pos<w.offset+w.text.length))throw Error('Cue inside a many-to-many pronunciation mapping is ambiguous');
    }
    const metadata=measuredSpeechSchema.parse({schemaVersion:1,sceneId:scene.id,inputHash,audioHash:hash(audio),decodedSeconds,
      origin:source.origin,voiceId:source.voiceId,modelId:source.modelId,originalAlignment:response.alignment??null,normalizedAlignment:response.normalized_alignment??null});
    // Cache metadata omits scene identity so identical speech can be reused by another scene.
    const {sceneId,...shared}=metadata;
    await store.write('audio/speech.mp3',audio);
    await store.write('speech.json',canonical({...shared,responseHash:hash(raw)}));
    return {metadata,audio,generated};
  });
}
