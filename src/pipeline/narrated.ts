import {bundle} from '@remotion/bundler';
import {renderMedia,renderStill,selectComposition} from '@remotion/renderer';
import {mkdtemp,rm,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {withRun} from '../storage/local.ts';
import {checked,resolveDraft,savePlan,approve} from './fixture.ts';
import {planSchema} from '../contracts/plan.ts';
import {productionSchema} from '../contracts/production.ts';
import {cachedSpeech,type SpeechSource} from './speech-cache.ts';
import {compileNarrated} from '../timing/narrated.ts';
import {offlineSpeech} from '../providers/offline-speech.ts';
import {elevenLabs,liveConfig} from '../providers/elevenlabs.ts';
import {canonical,hash,key} from './hash.ts';
import {engineKey} from './engine-key.ts';
import {mediaBin,decodePcm} from '../validation/audio.ts';

export async function offlineDemo(root:string,run:string){
 const source=run.split('/');
 const {plan,config}=await withRun(root,source,async store=>{
   const {m}=await checked(store,source);
   return {plan:planSchema.parse(JSON.parse((await store.read('plan.json')).toString())),config:m.config};
 });
 const {ownerId,projectId,versionId,parentVersionId,...draft}=plan;
 const testPlan=resolveDraft({...draft,warnings:[...draft.warnings,'Offline test only: Windows speech word clips and mock alignment. No live voice or storyboard approval inferred.']},projectId+'-offline-test');
 const {ownerId:_owner,projectId:_project,versionId:_version,parentVersionId:_parent,...testDraft}=testPlan;
 const review=await savePlan(root,testPlan,{mode:'fixture',fixture:testPlan.projectId,fixtureHash:key(testDraft),node:process.version},new Date().toISOString());
 await approve(root,review.run,review.planHash,'offline-test');
 return generateNarrated(root,review.run,{offline:true});
}

export async function generateNarrated(root:string,run:string,options:{offline:boolean;maxCharacters?:number;confirmed?:boolean;env?:NodeJS.ProcessEnv;cachedOnly?:boolean;reviewOutsideTarget?:boolean}){
 if(options.reviewOutsideTarget&&(!options.cachedOnly||options.offline))throw Error('Duration exception requires the cached-only live review mode');
 const scope=run.split('/');
 if(scope[0]!=='local')throw Error('Expected local run');
 return withRun(root,scope,async store=>{
  const {m,planHash}=await checked(store,scope);
  if(m.state!=='approved')throw Error('Explicit storyboard approval required before narration');
  const plan=planSchema.parse(JSON.parse((await store.read('plan.json')).toString()));
  let budget=options.maxCharacters??0,spent=0;
  let source:SpeechSource;
  if(options.offline){
    const voiceId=plan.input.voicePreset==='indian-english-male'?'Microsoft David Desktop':'Microsoft Zira Desktop';
    source={origin:'offline-test',voiceId,modelId:'windows-word-clip-mock-v2',generate:text=>offlineSpeech(text,voiceId)};
  }else{
    if(!options.cachedOnly&&(!options.confirmed||!Number.isSafeInteger(budget)||budget<1||budget>10000))throw Error('Live speech requires explicit Free Tier confirmation and a character budget (1–10000)');
    if(m.config.mode!=='gemini')throw Error('Live speech requires an explicitly approved Gemini storyboard');
    if(!options.cachedOnly&&JSON.parse((await store.read('gemini-report.json')).toString()).offlineVisualReview)throw Error('Offline visual comparison permits cached speech only');
    const config=liveConfig(options.env??process.env,plan.input.voicePreset),provider=elevenLabs(config);
    if(options.cachedOnly){
      const blocked=async()=>{throw Error('Cached-only review forbids all new speech requests');};
      source={origin:'elevenlabs',voiceId:config.voiceId,modelId:config.modelId,generate:blocked,beforeRequest:blocked};
    }else source={origin:'elevenlabs',voiceId:config.voiceId,modelId:config.modelId,generate:provider.generate,
      beforeRequest:async characters=>{
        if(characters>budget-spent)throw Error('Authorized speech character budget exhausted');
        await provider.preflight(characters);
        spent+=characters;
      }};
  }
  const clips:Awaited<ReturnType<typeof cachedSpeech>>[]=[];
  for(const scene of plan.scenes)clips.push(await cachedSpeech(root,plan,scene,source));
  const timeline=compileNarrated(plan,clips.map(c=>c.metadata));
  if(!timeline.inTargetBand&&!options.offline&&!options.reviewOutsideTarget)throw Error('Measured duration outside target acceptance band; cached narration preserved for approved revision');
  const dependencyKey=await engineKey(key({planHash,timeline,clips:clips.map(c=>c.metadata),reviewOutsideTarget:options.reviewOutsideTarget===true}));
  const productionScope=[plan.ownerId,plan.projectId,'video-'+dependencyKey.slice(0,40)];
  return withRun(root,productionScope,async output=>{
   const outputDir=path.join(root,...productionScope);
   if(await output.exists('production.json')){
     const saved=productionSchema.parse(JSON.parse((await output.read('production.json')).toString()));
     if(saved.dependencyKey!==dependencyKey||saved.planHash!==planHash||saved.sourceRun!==run)throw Error('Production checkpoint mismatch');
     for(const ref of saved.artifacts)if(ref.dependencyKey!==dependencyKey||await output.hash(ref.path)!==ref.hash)throw Error('Production artifact integrity failure');
     return {run:productionScope.join('/'),output:path.join(outputDir,'output.mp4'),qa:JSON.parse((await output.read('qa.json')).toString()),generatedScenes:clips.filter(c=>c.generated).length};
   }
   const temp=await mkdtemp(path.join(tmpdir(),'videocraft-narrated-')),start=Date.now();
   const refs:{path:string;hash:string;dependencyKey:string}[]=[];
   async function save(name:string,data:Buffer|string){
     await output.write(name,data);refs.push({path:name,hash:hash(data),dependencyKey});
   }
   try{
    const publicDir=path.join(temp,'public');await mkdir(path.join(publicDir,'audio'),{recursive:true});
    for(const clip of clips){
      const name='audio/'+clip.metadata.sceneId+'.mp3';
      await writeFile(path.join(publicDir,name),clip.audio);
      await save(name,clip.audio);await save('alignment/'+clip.metadata.sceneId+'.json',canonical(clip.metadata));
    }
    const inputProps={plan,narrated:timeline};
    await save('timeline.json',canonical(timeline));await save('captions.json',canonical(timeline.scenes.flatMap(s=>s.captions)));
    await save('studio-props.json',canonical(inputProps));
    const serveUrl=await bundle({entryPoint:path.resolve('src/video/narrated.tsx'),outDir:path.join(temp,'bundle'),publicDir,enableCaching:false});
    const renderOptions={serveUrl,inputProps,browserExecutable:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',logLevel:'error' as const};
    const composition=await selectComposition({...renderOptions,id:'NarratedVideo'});
    const file=path.join(temp,'output.mp4');
    await renderMedia({...renderOptions,composition,codec:'h264',audioCodec:'aac',concurrency:2,outputLocation:file});
    const streams=JSON.parse(execFileSync(path.join(mediaBin,'ffprobe.exe'),['-v','error','-show_streams','-of','json',file],{encoding:'utf8'})).streams;
    const v=streams.find((s:{codec_type:string})=>s.codec_type==='video'),a=streams.find((s:{codec_type:string})=>s.codec_type==='audio');
    const seconds=timeline.totalFrames/30;
    if(streams.length!==2||v?.codec_name!=='h264'||a?.codec_name!=='aac'||v.width!==1080||v.height!==1920||v.avg_frame_rate!=='30/1'||
      Number(v.nb_frames)!==timeline.totalFrames||Math.abs(Number(v.duration)-seconds)>.001||Math.abs(Number(a.duration)-seconds)>.1)throw Error('Unexpected narrated encoded profile');
    execFileSync(path.join(mediaBin,'ffmpeg.exe'),['-v','error','-xerror','-i',file,'-c:v','libx264','-preset','ultrafast','-c:a','aac','-f','null','-']);
    const decoded=decodePcm(file);
    if(!decoded.some(byte=>byte!==0)||decoded.length/88200<seconds-.1)throw Error('Encoded audio missing or truncated');
    for(const [i,s] of timeline.scenes.entries()){
      const still=path.join(temp,'still.png');
      const frame=s.beats.length?Math.floor((s.beats[0].start+s.beats[0].end)/2):Math.floor((s.start+s.end)/2);
      await renderStill({...renderOptions,composition,frame,output:still,imageFormat:'png'});
      await save('preview-frames/scene-'+(i+1)+'.png',await readFile(still));
    }
    const bytes=await readFile(file);
    const qa={schemaVersion:1,planHash,dependencyKey,origin:source.origin,width:1080,height:1920,fps:30,frames:timeline.totalFrames,
      seconds,bytes:bytes.length,videoCodec:v.codec_name,audioCodec:a.codec_name,audioSeconds:Number(a.duration),decoded:true,inTargetBand:timeline.inTargetBand,
      elapsedMs:Date.now()-start,productionStatus:options.offline?'offline-test-only':timeline.inTargetBand?'ready-for-review':'out-of-band-review-only'};
    await save('output.mp4',bytes);await save('qa.json',canonical(qa));
    await output.write('production.json',canonical(productionSchema.parse({schemaVersion:1,sourceRun:run,planHash,dependencyKey,origin:source.origin,
      state:'ready-for-review',startedAt:new Date(start).toISOString(),finishedAt:new Date().toISOString(),scenes:clips.map(c=>({sceneId:c.metadata.sceneId,inputHash:c.metadata.inputHash,audioHash:c.metadata.audioHash})),artifacts:refs})));
    return {run:productionScope.join('/'),output:path.join(outputDir,'output.mp4'),qa,generatedScenes:clips.filter(c=>c.generated).length};
   }finally{await rm(temp,{recursive:true,force:true});}
  });
 });
}
