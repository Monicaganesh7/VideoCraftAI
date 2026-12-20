import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../src/pipeline/fixture.ts';
import {sceneSchema} from '../src/contracts/plan.ts';
import {assetNames,placeSemantics,semanticObject,labelLines,connectorLabelPosition} from '../src/visuals/semantic.ts';
import {compileSynthetic} from '../src/timing/synthetic.ts';
import {motionAt} from '../src/visuals/motion.ts';
import {normalizeStoryboard} from '../src/providers/gemini-normalize.ts';
import {speechKey,type SpeechSource} from '../src/pipeline/speech-cache.ts';

test('premium semantic layouts are bounded and relationships stay declarative',async()=>{
 for(const name of ['api-premium','habit-premium']){
  const p=await fixture(name);
  const t=compileSynthetic(p);
  assert.equal(t.scenes.length,3);
  for(const scene of p.scenes){
   assert.equal(scene.visual.mode,'vector');
   if(scene.visual.mode!=='vector')continue;
   const objects=scene.visual.objects.filter(o=>o.kind==='semantic');
   const positions=placeSemantics(objects,scene.composition!.arrangement!);
   for(const [id,pos] of positions){assert.ok(pos.x-pos.size/2>=0&&pos.x+pos.size/2<=1000,id);assert.ok(pos.y-pos.size/2>=0&&pos.y+pos.size/2<=1000,id);}
   assert.ok(scene.visual.objects.filter(o=>o.kind==='connector').every(c=>positions.has(c.from)&&positions.has(c.to)));
  }
 }
 assert.equal(assetNames.length,20);
 assert.equal(semanticObject.safeParse({id:'x',kind:'semantic',asset:'remote-svg'}).success,false);
 assert.equal(semanticObject.safeParse({id:'x',kind:'semantic',asset:'book',href:'https://evil.test'}).success,false);
});
test('semantic contract rejects invalid connector targets, partial coordinates and bad trace destinations',async()=>{
 const s=(await fixture('api-premium')).scenes[0];
 if(s.visual.mode!=='vector')throw Error('expected vector');
 const [bg,subject,other,connection]=s.visual.objects;
 for(const objects of [
  [bg,{...subject,x:20},other,connection],
  [bg,{...subject,x:10,y:10,size:800},other,connection],
  [bg,subject,other,{...connection,to:'missing'}],
  [bg,subject,other,{...connection,from:'client',to:'client'}]
 ])assert.equal(sceneSchema.safeParse({...s,visual:{...s.visual,objects}}).success,false);
 const invalid={...s,composition:{...s.composition!,beats:[{...s.composition!.beats[0],targetId:'client'}]}};
 assert.equal(sceneSchema.safeParse(invalid).success,false);
});
test('trace and activate are deterministic and preserve cached speech key when art changes',async()=>{
 const p=await fixture('api-premium'),t=compileSynthetic(p),trace=t.scenes[0].beats![0];
 assert.equal(motionAt(trace.targetId,[trace],trace.start-1).trace,0);
 assert.ok(motionAt(trace.targetId,[trace],Math.floor((trace.start+trace.end)/2)).trace>0);
 assert.equal(motionAt(trace.targetId,[trace],trace.end).trace,1);
 const activate=t.scenes[1].beats!.find(b=>b.preset==='activate')!;
 assert.equal(motionAt(activate.targetId,[activate],activate.end).active,1);
 const source:SpeechSource={origin:'offline-test',voiceId:'fixture',modelId:'fixture',generate:async()=>{throw Error('no generation')}};
 const changed={...p.scenes[0],purpose:'A different illustration'};
 assert.equal(speechKey(changed,source),speechKey(p.scenes[0],source));
});
test('Gemini packed semantic geometry decodes through strict existing scene validation',async()=>{
 const s=(await fixture('api-premium')).scenes[0];
 if(s.visual.mode!=='vector')throw Error('expected vector');
 const draft={scenes:[{...s,visual:{...s.visual,objects:s.visual.objects.map(o=>o.kind==='semantic'&&o.id==='client'?{...o,geometry:[245,375,405]}:o)}}]};
 const result=normalizeStoryboard(draft);
 const parsed=sceneSchema.parse((result.draft.scenes as unknown[])[0]);
 assert.ok(parsed.visual.objects.some(o=>o.kind==='semantic'&&o.id==='client'&&o.size===405));
 assert.equal(result.changes.filter(c=>c.reason.includes('geometry')).length,4);
});

test('semantic labels wrap on word boundaries and screen content is restricted',async()=>{
 assert.deepEqual(labelLines('Photovoltaic cells'),['Photovoltaic','cells']);
 assert.deepEqual(labelLines('Household AC'),['Household AC']);
 const s=(await fixture('api-premium')).scenes[1];
 if(s.visual.mode!=='vector')throw Error('expected vector');
 const objects=s.visual.objects.map(o=>o.kind==='semantic'&&o.asset==='database'?{...o,displayText:'unexpected'}:o);
 assert.equal(sceneSchema.safeParse({...s,visual:{...s.visual,objects}}).success,false);
});

test('connector label placement takes a safe alternate offset when the preferred point crowds a subject label',()=>{
 const box={left:250,right:410,top:240,bottom:310};
 const p=connectorLabelPosition(300,300,1,0,'Energy',[box]);
 assert.notEqual(p.y,266);
 assert.ok(p.y>348||p.y<240);
});
