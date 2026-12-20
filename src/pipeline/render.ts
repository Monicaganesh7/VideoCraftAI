import {engineKey} from './engine-key.ts';
import {bundle} from '@remotion/bundler';
import {renderMedia,renderStill,selectComposition} from '@remotion/renderer';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {withRun} from '../storage/local.ts';
import {checked} from './fixture.ts';
import {planSchema} from '../contracts/plan.ts';
import {manifestSchema} from '../contracts/manifest.ts';
import {compileSynthetic} from '../timing/synthetic.ts';
import {canonical,hash} from './hash.ts';

export async function renderFixture(root:string,run:string,silentReview=false){
 const scope=run.split('/');
 if(scope[0]!=='local')throw Error('Expected local fixture');
 return withRun(root,scope,async store=>{
   const {m,planHash}=await checked(store,scope);
   if(m.config.mode!=='fixture'&&!silentReview)throw Error('Provider storyboard requires explicit silent review mode');
   if(silentReview&&m.config.mode==='fixture')throw Error('Silent review requires a provider storyboard');
   if(!silentReview&&m.state!=='approved')throw Error('Explicit storyboard approval required');
   const fingerprint=await engineKey(planHash);
   if(m.stages.render?.status==='succeeded'){
     const qa=JSON.parse((await store.read('qa.json')).toString());
     if(qa.fingerprint!==fingerprint)throw Error('Archived render uses a different engine. Preserve this run and create a fresh output root for a new render.');
     return qa;
   }
   const plan=planSchema.parse(JSON.parse((await store.read('plan.json')).toString()));
   const timeline=compileSynthetic(plan),inputProps={plan};
   const temp=await mkdtemp(path.join(tmpdir(),'videocraft-render-'));
   const start=Date.now();
   try{
     const serveUrl=await bundle({entryPoint:path.resolve(silentReview?'src/video/gemini.tsx':'src/video/index.tsx'),outDir:path.join(temp,'bundle')});
     const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
     const browserExecutable=await access(edge).then(()=>edge,()=>undefined);
     const options={serveUrl,inputProps,browserExecutable,logLevel:'error' as const};
     const composition=await selectComposition({...options,id:silentReview?'GeminiStoryboard':'Fixture'});
     const file=path.join(temp,'output.mp4');
     await renderMedia({...options,composition,codec:'h264',muted:true,concurrency:2,outputLocation:file});
     const bin=path.resolve('node_modules/@remotion/compositor-win32-x64-msvc');
     const stream=JSON.parse(execFileSync(path.join(bin,'ffprobe.exe'),['-v','error','-show_streams','-of','json',file],{encoding:'utf8'})).streams;
     const v=stream[0];
     if(stream.length!==1||v.codec_name!=='h264'||v.width!==1080||v.height!==1920||v.avg_frame_rate!=='30/1'||Number(v.nb_frames)!==timeline.totalFrames||Math.abs(Number(v.duration)-timeline.totalFrames/30)>.001)throw Error('Unexpected encoded profile');
     execFileSync(path.join(bin,'ffmpeg.exe'),['-v','error','-xerror','-i',file,'-c:v','libx264','-preset','ultrafast','-f','null','-']);
     async function save(name:string,data:Buffer|string){
       await store.write(name,data);
       m.artifacts.push({path:name,hash:hash(data),dependencyKey:planHash});
     }
     for(const [i,s] of timeline.scenes.entries()){
       const still=path.join(temp,'still-'+i+'.png');
       await renderStill({...options,composition,frame:s.end-1,output:still,imageFormat:'png'});
       await save('preview-frames/scene-'+(i+1)+'.png',await readFile(still));
     }
     const bytes=await readFile(file);
     const qa={fingerprint,...(silentReview?{reviewOnly:true}:{}),source:timeline.source,planHash,codec:v.codec_name,width:v.width,height:v.height,fps:30,frames:timeline.totalFrames,seconds:Number(v.duration),bytes:bytes.length,elapsedMs:Date.now()-start,decoded:true};
     await save('timeline.json',canonical(timeline));
     await save('captions.json',canonical(timeline.scenes.flatMap(s=>s.captions)));
     await save('output.mp4',bytes);
     await save('qa.json',canonical(qa));
     m.stages.render={status:'succeeded',attempts:1,startedAt:new Date(start).toISOString(),finishedAt:new Date().toISOString()};
     await store.write('manifest.json',canonical(manifestSchema.parse(m)));
     return qa;
   }finally{await rm(temp,{recursive:true,force:true});}
 });
}
