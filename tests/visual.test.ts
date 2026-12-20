import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../src/pipeline/fixture.ts';
import {compileSynthetic} from '../src/timing/synthetic.ts';
import {appearance} from '../src/visuals/appearance.ts';
import {sceneSchema} from '../src/contracts/plan.ts';
import {validPath} from '../src/visuals/vector.ts';
test('explicit bounded path grammar',()=>{
 assert.ok(validPath('M 0 0 Q 10 20 30 40 L 15 10 Z'));
 for(const d of ['M0','m10 10','M0 0 L9999 0','M0 0 <script>','M0 0 A 1 2','M0,,0'])assert.equal(validPath(d),false);
});
test('vector hierarchy accepts numeric transforms and rejects cycles, foreign content and invalid depth',async()=>{
 const scene=(await fixture('water-cycle')).scenes.at(-1)!;
 const group={id:'g',kind:'group',transform:{x:0,y:2,scale:1}};
 const shape={...scene.visual.objects[0],parentId:'g'};
 const check=(objects:unknown[])=>sceneSchema.safeParse({...scene,visual:{...scene.visual,objects}}).success;
 assert.ok(check([group,shape]));
 for(const objects of [[{...group,parentId:'g'},shape],[shape],[group,{...shape,onclick:'bad'}],[group,{...shape,kind:'foreignObject'}],
 [group,...Array.from({length:4},(_,i)=>({...group,id:'g'+i,parentId:i?'g'+(i-1):'g'})),{...shape,parentId:'g3'}]])assert.equal(check(objects),false);
});
test('synthetic scene and caption intervals partition every frame exactly',async()=>{
 for(const name of ['api-flow','water-cycle','first-page','small-habits']){
 const p=await fixture(name),t=compileSynthetic(p);assert.deepEqual(t,compileSynthetic(p));
 for(let i=0;i<t.totalFrames;i++){
 const s=t.scenes.filter(v=>v.start<=i&&i<v.end);assert.equal(s.length,1);
 assert.equal(s[0].captions.filter(c=>c.start<=i&&i<c.end).length,1);
 assert.equal(s[0].words.filter(c=>c.start<=i&&i<c.end).length,1);
 }
 }
});
test('component reveal starts at the selected occurrence and ends on its final frame',async()=>{
 const plan=await fixture('first-page'),scene=plan.scenes[1],cue=scene.events[0].cue;
 cue.phrase='dot';cue.occurrence=2;
 const track=compileSynthetic(plan).scenes[1],event=track.events[0];
 assert.equal(event.start,track.words.filter(w=>w.text.startsWith('dot'))[1].start);
 assert.equal(appearance(event.targetId,track,event.start-1).opacity,0);
 assert.ok(appearance(event.targetId,track,event.start).opacity>0);
 assert.equal(appearance(event.targetId,track,event.end-1).opacity,1);
 scene.events[0].durationMs=5000;assert.throws(()=>compileSynthetic(plan),/outside/);
});
