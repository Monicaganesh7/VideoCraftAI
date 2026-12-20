import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../src/pipeline/fixture.ts';
import {vectorObject} from '../src/visuals/vector.ts';
import {compileSynthetic} from '../src/timing/synthetic.ts';
import {appearance} from '../src/visuals/appearance.ts';
import {renderKey} from '../src/pipeline/engine-key.ts';
test('style and geometry fields reject unsafe values',()=>{
 const line={id:'line',kind:'line',x1:0,y1:0,x2:100,y2:100,width:4,fillToken:'light'};
 assert.ok(vectorObject.safeParse(line).success);
 for(const fields of [{width:0},{fillToken:'url(a)'},{opacity:2},{transform:{x:0,y:0,rotate:361}}])assert.ok(!vectorObject.safeParse({...line,...fields}).success);
 assert.ok(!vectorObject.safeParse({id:'bad',kind:'polygon',fillToken:'accent',points:[[1,2]]}).success);
});
test('illustrated fixtures fit the title and caption regions and animate at bounded cue frames',async()=>{
 for(const name of ['api-exchange','water-atlas']){
 const plan=await fixture(name),timeline=compileSynthetic(plan);
 for(const [i,s] of timeline.scenes.entries()){
 assert.ok(plan.scenes[i].purpose.length<=20);
 assert.ok(s.captions.every(c=>c.text.length<=28));
 for(const event of s.events.filter(e=>e.action==='translate')){
 const before=appearance(event.targetId,s,event.start-1),end=appearance(event.targetId,s,event.end-1);
 assert.deepEqual([before.x,before.y],[0,0]);
 assert.deepEqual([end.x,end.y],[event.to!.x,event.to!.y]);
 }
 }
 }
});
test('checkpoint identity changes with either the plan or rendering dependencies',()=>{
 assert.equal(renderKey('a',['b']),renderKey('a',['b']));
 assert.notEqual(renderKey('a',['b']),renderKey('a',['c']));
 assert.notEqual(renderKey('a',['b']),renderKey('c',['b']));
});

test('pulse finishes at original scale and reveal stays hidden before its phrase',async()=>{
 const plan=await fixture('water-atlas'),t=compileSynthetic(plan);
 const pulse=t.scenes[0].events.find(e=>e.action==='pulse')!;
 assert.equal(appearance('sun',t.scenes[0],pulse.start-1).scale,1);
 assert.ok(appearance('sun',t.scenes[0],pulse.start+8).scale>1);
 assert.equal(appearance('sun',t.scenes[0],pulse.end).scale,1);
 const reveal=t.scenes[1].events.find(e=>e.targetId==='cloud')!;
 assert.equal(appearance('cloud',t.scenes[1],reveal.start-1).opacity,0);
 assert.equal(appearance('cloud',t.scenes[1],reveal.end).opacity,1);
});
