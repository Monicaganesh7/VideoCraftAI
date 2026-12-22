import { z } from 'zod';
import type { InputConfig } from '../contracts/plan.ts';

export const alignmentSchema = z.object({
  characters: z.array(z.string().min(1).max(8)).min(1).max(20000),
  character_start_times_seconds: z.array(z.number().finite().nonnegative()).max(20000),
  character_end_times_seconds: z.array(z.number().finite().nonnegative()).max(20000)
}).strict().superRefine((a, ctx) => {
  const starts = a.character_start_times_seconds, ends = a.character_end_times_seconds;
  if (starts.length !== a.characters.length || ends.length !== starts.length ||
      starts.some((start, i) => ends[i] < start || (i > 0 && (start < starts[i-1] || ends[i] < ends[i-1]))))
    ctx.addIssue({code:'custom',message:'Invalid alignment arrays or timestamp order'});
});
export type CharacterAlignment = z.infer<typeof alignmentSchema>;
export const responseSchema = z.object({
  audio_base64: z.string().min(4).max(16000000).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  alignment: alignmentSchema.nullable().optional(),
  normalized_alignment: alignmentSchema.nullable().optional()
});
export const settings = { stability: 0.5, similarity_boost: 0.75 } as const;
export function voiceConfig(env: NodeJS.ProcessEnv, preset: InputConfig['voicePreset']) {
  const voiceId=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).parse(env[preset==='indian-english-male'?'ELEVENLABS_VOICE_ID_INDIAN_MALE':'ELEVENLABS_VOICE_ID_INDIAN_FEMALE']);
  const modelId=z.literal('eleven_multilingual_v2').parse(env.ELEVENLABS_MODEL?.trim()||'eleven_multilingual_v2');
  return {voiceId, modelId};
}
export function liveConfig(env: NodeJS.ProcessEnv, preset:InputConfig['voicePreset']) {
  const apiKey=env.ELEVENLABS_API_KEY?.trim();
  if(!apiKey)throw Error('ELEVENLABS_API_KEY is required in .env.elevenlabs');
  return {apiKey, ...voiceConfig(env, preset)};
}
export function elevenLabs(config:ReturnType<typeof liveConfig>, fetcher=fetch) {
  async function request(route:string,body?:object){
    let response:Response;
    try{
      response=await fetcher('https://api.elevenlabs.io/v1/'+route,{method:body?'POST':'GET',redirect:'error',
        signal:AbortSignal.timeout(body?120000:15000),headers:{'xi-api-key':config.apiKey,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined});
    }catch{throw Error('ElevenLabs transport or timeout; request outcome may be unknown. No automatic retry.');}
    if(!response.ok)throw Error('ElevenLabs HTTP '+response.status+'; no automatic retry.');
    try{
      const raw=await response.text();
      if(Buffer.byteLength(raw)>17000000)throw Error('size');
      return raw;
    }catch{throw Error('ElevenLabs response unreadable or too large; no automatic retry.');}
  }
  return {
    async preflight(characters:number){
      const quota=z.object({tier:z.string(),character_count:z.number().int().nonnegative(),character_limit:z.number().int().nonnegative(),
        can_extend_character_limit:z.boolean(),max_credit_limit_extension:z.union([z.number(),z.literal('unlimited')]).optional()}).parse(JSON.parse(await request('user/subscription')));
      if(quota.tier!=='free'||quota.can_extend_character_limit||(quota.max_credit_limit_extension??0)!==0||
         quota.character_limit-quota.character_count<characters)throw Error('ElevenLabs free quota or no-overage verification failed');
      const voice=z.object({voice_id:z.literal(config.voiceId),category:z.string().optional(),available_for_tiers:z.array(z.string()).nullable().optional()}).parse(JSON.parse(await request('voices/'+config.voiceId)));
      if(voice.category==='professional'||(voice.available_for_tiers?.length?!voice.available_for_tiers.includes('free'):voice.category!=='premade'))
        throw Error('Selected voice is not eligible for verified Free Tier use');
    },
    generate(text:string){
      return request('text-to-speech/'+config.voiceId+'/with-timestamps?output_format=mp3_44100_128',
        {text,model_id:config.modelId,voice_settings:settings});
    }
  };
}
