import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fixture,planFixture,savePlan,approve} from '../src/pipeline/fixture.ts';
import {speechInput,alignedWords} from '../src/timing/speech.ts';
import {compileNarrated,groupCaptions,type MeasuredSpeech} from '../src/timing/narrated.ts';
import {elevenLabs,liveConfig,alignmentSchema} from '../src/providers/elevenlabs.ts';
import {cachedSpeech,speechKey,type SpeechSource} from '../src/pipeline/speech-cache.ts';
import {generateNarrated} from '../src/pipeline/narrated.ts';
import {mediaBin,waveFromPcm,decodedAudioSeconds} from '../src/validation/audio.ts';
import {key} from '../src/pipeline/hash.ts';

function mockAlignment(text:string,step=.08){
 const characters=Array.from(text);
 return {characters,character_start_times_seconds:characters.map((_,i)=>i*step),
 character_end_times_seconds:characters.map((_,i)=>(i+1)*step)};
}
test('speech mapping follows exact repeated phrase occurrences and explicit pronunciation substitutions',async()=>{
 const plan=await fixture('api-flow'),scene=plan.scenes[0];
 scene.narration=[{id:'line',text:'API calls API again.'}];
 scene.pronunciation=[{cue:{blockId:'line',phrase:'API',occurrence:2},spoken:'A P I'}];
 const input=speechInput(scene);
 assert.equal(input.text,'API calls A P I again.');
 const alignment=mockAlignment(input.text);
 const words=alignedWords(scene,alignment,null,2);
 assert.equal(words[2].text,'API');
 assert.equal(words[2].start,10*.08);
 assert.throws(()=>alignedWords(scene,mockAlignment('unrelated'),null,3),/cannot be mapped/);
 assert.throws(()=>alignedWords(scene,alignment,null,.2),/exceeds decoded/);
 assert.equal(alignmentSchema.safeParse({...alignment,character_end_times_seconds:[1]}).success,false);
 assert.throws(()=>speechInput({...scene,pronunciation:[{cue:{blockId:'line',phrase:'PI',occurrence:1},spoken:'pie'}]}),/complete words/);
});
test('measured durations drive scene offsets, phrase cues, pauses and nonoverlapping captions',async()=>{
 const plan=await fixture('api-flow');
 const speech:MeasuredSpeech[]=plan.scenes.map(scene=>{
   const alignment=mockAlignment(speechInput(scene).text);
   return {schemaVersion:1,sceneId:scene.id,inputHash:key(scene.id),audioHash:key('audio'+scene.id),origin:'offline-test',
     voiceId:'fixture',modelId:'fixture',decodedSeconds:alignment.character_end_times_seconds.at(-1)!+.5,originalAlignment:alignment,normalizedAlignment:null};
 });
 const timeline=compileNarrated(plan,speech);
 assert.equal(timeline.scenes[1].start,timeline.scenes[0].end);
 assert.equal(timeline.totalFrames,speech.reduce((sum,s)=>sum+Math.ceil(s.decodedSeconds*30),0));
 assert.deepEqual(timeline,compileNarrated(plan,speech));
 const first=timeline.scenes[0];const event=first.events[0];
 const cue=plan.scenes[0].events[0].cue;
 assert.equal(event.start,first.words.find(w=>cue.phrase.startsWith(w.text))!.start+Math.floor(plan.scenes[0].events[0].offsetMs*.03));
 for(const scene of timeline.scenes)scene.captions.forEach((caption,i)=>{assert.ok(caption.end>caption.start);if(i)assert.ok(scene.captions[i-1].end<=caption.start);});
 assert.equal(groupCaptions([{block:'a',text:'one',offset:0,start:0,end:3},{block:'a',text:'two',offset:4,start:40,end:43}]).length,2);
 assert.throws(()=>compileNarrated(plan,[{...speech[0],originalAlignment:null},speech[1]]),/cannot be mapped/);
});
test('ElevenLabs uses configured preset, verified free quota and timestamp endpoint; redacts HTTP failures',async()=>{
 const env={ELEVENLABS_API_KEY:'secret',ELEVENLABS_VOICE_ID_INDIAN_MALE:'male',ELEVENLABS_VOICE_ID_INDIAN_FEMALE:'female'};
 assert.equal(liveConfig(env,'indian-english-female').voiceId,'female');
 const requests:string[]=[];
 const fetcher:typeof fetch=async(url,init)=>{
  const route=String(url);requests.push(route);assert.equal(new Headers(init?.headers).get('xi-api-key'),'secret');
  if(route.endsWith('subscription'))return Response.json({tier:'free',character_count:99,character_limit:1000,can_extend_character_limit:false,max_credit_limit_extension:0});
  if(route.endsWith('/male'))return Response.json({voice_id:'male',available_for_tiers:['free']});
  assert.match(route,/male\/with-timestamps\?output_format=mp3_44100_128/);
  assert.equal(JSON.parse(String(init!.body)).text,'Hello');
  return new Response('test-response');
 };
 const provider=elevenLabs(liveConfig(env,'indian-english-male'),fetcher);
 await assert.rejects(provider.preflight(902),/quota/);
 await provider.preflight(100);assert.equal(await provider.generate('Hello'),'test-response');
 assert.equal(requests.length,4);
 const rejected=elevenLabs(liveConfig(env,'indian-english-male'),async()=>new Response('secret',{status:429}));
 await assert.rejects(rejected.generate('Hello'),/^Error: ElevenLabs HTTP 429; no automatic retry\.$/);
});
test('decoded audio cache reuses compatible speech, regenerates changed narration only and blocks ambiguous requests',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'speech-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const plan=await fixture('api-flow');
 const pcm=Buffer.alloc(44100*2*8);
 for(let i=0;i<pcm.length/2;i++)pcm.writeInt16LE(Math.round(Math.sin(i*.05)*1000),i*2);
 const file=path.join(root,'test.mp3');
 execFileSync(path.join(mediaBin,'ffmpeg.exe'),['-v','error','-f','wav','-i','pipe:0','-c:a','libmp3lame',file],{input:waveFromPcm(pcm)});
 const audio=await import('node:fs/promises').then(fs=>fs.readFile(file));
 assert.ok(Math.abs(decodedAudioSeconds(audio)-8)<.1);
 let calls=0;
 const source:SpeechSource={origin:'offline-test',voiceId:'test',modelId:'test',generate:async text=>{
   calls++;return JSON.stringify({audio_base64:audio.toString('base64'),alignment:mockAlignment(text,.04)});
 }};
 for(const scene of plan.scenes)await cachedSpeech(root,plan,scene,source);
 for(const scene of plan.scenes)assert.equal((await cachedSpeech(root,plan,scene,source)).generated,false);
 assert.equal(calls,plan.scenes.length);
 const revised=structuredClone(plan.scenes[0]);revised.narration[0].text+=' End.';
 await cachedSpeech(root,plan,revised,source);assert.equal(calls,plan.scenes.length+1);
 assert.notEqual(speechKey(revised,source),speechKey(revised,{...source,voiceId:'other'}));
 const broken={...source,voiceId:'failure',generate:async()=>{throw Error('unknown')}};
 await assert.rejects(cachedSpeech(root,plan,revised,broken),/unknown/);
 await assert.rejects(cachedSpeech(root,plan,revised,broken),/outcome unknown/);
 const review=await planFixture(root,'api-flow');
 await assert.rejects(generateNarrated(root,review.run,{offline:true}),/approval required/);
});

test('review duration exception requires cache-only mode and cannot journal a new speech request',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'cache-only-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const plan=await fixture('api-flow');
 const {ownerId,projectId,versionId,parentVersionId,...draft}=plan;
 const review=await savePlan(root,plan,{mode:'gemini',model:'gemini-test',draftHash:key(draft),node:process.version},new Date().toISOString(),
   {'gemini-response-1.json':'{}','gemini-report.json':'{}','studio-props.json':'{}'});
 await approve(root,review.run,review.planHash,'test-operator');
 await assert.rejects(generateNarrated(root,review.run,{offline:false,reviewOutsideTarget:true}),/cached-only/);
 await assert.rejects(generateNarrated(root,review.run,{offline:false,cachedOnly:true,reviewOutsideTarget:true,
   env:{ELEVENLABS_API_KEY:'test',ELEVENLABS_VOICE_ID_INDIAN_FEMALE:'test-female',ELEVENLABS_VOICE_ID_INDIAN_MALE:'test-male'}}),/forbids all new speech/);
 const project=path.join(root,ownerId,projectId);
 for(const dir of (await readdir(project)).filter(name=>name.startsWith('speech-')))assert.ok(!(await readdir(path.join(project,dir))).includes('speech-request.json'));
});


test('offline-authored visual comparison cannot initiate live speech',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'visual-review-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const plan=await fixture('api-premium');
 const {ownerId,projectId,versionId,parentVersionId,...draft}=plan;
 const review=await savePlan(root,plan,{mode:'gemini',model:'gemini-test',draftHash:key(draft),node:process.version},new Date().toISOString(),
   {'gemini-response-1.json':'{}','gemini-report.json':'{"offlineVisualReview":{"sourceRun":"test"}}','studio-props.json':'{}'});
 await approve(root,review.run,review.planHash,'offline-visual-review');
 await assert.rejects(generateNarrated(root,review.run,{offline:false,confirmed:true,maxCharacters:413,env:{ELEVENLABS_API_KEY:'test'}}),/permits cached speech only/);
});
