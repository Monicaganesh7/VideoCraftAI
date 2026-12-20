import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import {sceneSchema,planSchema} from '../contracts/plan.ts';
import {checked,resolveDraft,savePlan,approve} from './fixture.ts';
import {withRun} from '../storage/local.ts';
import {key,canonical} from './hash.ts';
import {compileSynthetic} from '../timing/synthetic.ts';
import {generateNarrated} from './narrated.ts';

const visualRevision=z.array(sceneSchema.innerType().pick({id:true,purpose:true,artDirection:true,visual:true,events:true,composition:true})
 .required({artDirection:true,composition:true})).min(1).max(12);

export async function premiumReview(root:string,run:string,render=false){
 const scope=run.split('/');
 if(scope[0]!=='local')throw Error('Expected an approved local source plan');
 const original=await withRun(root,scope,async store=>{
  const {m,planHash}=await checked(store,scope);
  if(m.state!=='approved'||m.config.mode!=='gemini')throw Error('Visual comparison requires an approved Gemini source');
  const plan=planSchema.parse(JSON.parse((await store.read('plan.json')).toString()));
  const rawFile=m.artifacts.find(a=>a.path==='gemini-response-2.json')?.path??'gemini-response-1.json';
  return {m,config:m.config,plan,planHash,rawFile,raw:(await store.read(rawFile)).toString(),report:JSON.parse((await store.read('gemini-report.json')).toString())};
 });
 const revisions=visualRevision.parse(JSON.parse(await readFile(new URL('../../fixtures/solar-premium-visuals.json',import.meta.url),'utf8')));
 if(revisions.length!==original.plan.scenes.length||revisions.some((r,i)=>r.id!==original.plan.scenes[i].id))throw Error('Visual fixture scene order does not match approved narration');
 const {ownerId,projectId,versionId,parentVersionId,...draft}=original.plan;
 const updated={...draft,input:{...draft.input,captionPreset:'highlighted'},warnings:[...draft.warnings,'Offline-authored P2.2 visual comparison; original approved speech unchanged. Review-only artifact.'],
  scenes:draft.scenes.map((s,i)=>({...s,...revisions[i]}))};
 const plan=resolveDraft(updated,projectId);
 compileSynthetic(plan);
 const review=await savePlan(root,plan,{...original.config,draftHash:key(updated)},new Date().toISOString(),{
   [original.rawFile]:original.raw,
   'gemini-report.json':JSON.stringify({...original.report,offlineVisualReview:{sourceRun:run,sourcePlanHash:original.planHash,authoredFixture:'solar-premium-visuals.json',narrationUnchanged:true,providerCalls:0}},null,2),
   'studio-props.json':canonical({plan})
 },original.m.stages.plan.attempts);
 if(!render)return review;
 // This is an explicitly authorized technical comparison, not a live production approval.
 await approve(root,review.run,review.planHash,'offline-visual-review');
 return generateNarrated(root,review.run,{offline:false,cachedOnly:true,reviewOutsideTarget:true});
}
