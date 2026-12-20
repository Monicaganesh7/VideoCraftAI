import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStoryboard } from '../src/providers/gemini-normalize.ts';
import { vectorObject } from '../src/visuals/vector.ts';
import { sceneSchema } from '../src/contracts/plan.ts';

const wrap = (objects: unknown[]) => ({ scenes: [{ visual: { mode: 'vector', objects }, composition: { tone: 'dark', beats: [] } }] });
function normalizedObjects(input: unknown) {
  const result = normalizeStoryboard(input);
  const scene = (result.draft.scenes as Array<{visual:{objects:unknown[]}}>)[0];
  return { objects: scene.visual.objects, changes: result.changes };
}
test('compact geometry decodes each supported shape, preserves valid styling and is idempotent', () => {
  const input = wrap([
    {id:'disc',kind:'circle',geometry:[100,200,30],fillToken:'warm'},
    {id:'oval',kind:'ellipse',geometry:[100,200,30,40],fillToken:'accent'},
    {id:'box',kind:'rect',geometry:[10,20,90,100],fillToken:'light'},
    {id:'edge',kind:'line',geometry:[0,20,90,100,6],fillToken:'mist'},
    {id:'triangle',kind:'polygon',geometry:[10,20,30,40,50,10],fillToken:'deep'}
  ]);
  const before = structuredClone(input);
  const result = normalizeStoryboard(input);
  assert.deepEqual(input, before);
  const {objects} = normalizedObjects(input);
  assert.deepEqual(vectorObject.parse(objects[0]), {id:'disc',kind:'circle',cx:100,cy:200,r:30,fillToken:'warm'});
  assert.equal(objects.length, 5);
  objects.forEach(o => vectorObject.parse(o));
  assert.deepEqual(normalizeStoryboard(result.draft).changes, []);
  assert.deepEqual(normalizeStoryboard(input), result);
});

test('legacy redundant landmarks, missing styles, and adjacent shape children normalize without changing geometry', () => {
  const {objects,changes} = normalizedObjects(wrap([
    {id:'panel',kind:'polygon',plane:'near',points:[[0,0],[100,0],[100,100]]},
    {id:'edge',kind:'line',parentId:'panel',x1:0,y1:0,x2:100,y2:100,points:[[0,0],[100,100]]},
    {id:'disc',kind:'circle',cx:100,cy:100,r:10,points:[[90,100],[100,90],[110,100],[100,110]]}
  ]));
  objects.forEach(o => vectorObject.parse(o));
  assert.deepEqual(objects.map(o => vectorObject.parse(o).id), ['panel-group','panel','edge','disc']);
  assert.deepEqual(objects[1], {id:'panel',kind:'polygon',points:[[0,0],[100,0],[100,100]],fillToken:'accent',parentId:'panel-group'});
  assert.equal((objects[2] as {width:number}).width,8);
  assert.ok(changes.some(c => c.reason.includes('redundant')));
});

test('reject conflicting, unbounded or nonredundant geometry and ambiguous hierarchy; strict schema still rejects unknown fields', () => {
  for (const object of [
    {id:'disc',kind:'circle',geometry:[100,100,20],cx:100},
    {id:'disc',kind:'circle',geometry:[100,100]},
    {id:'disc',kind:'circle',geometry:[100,100,2000]},
    {id:'disc',kind:'circle',cx:100,cy:100,r:20,points:[[1,2],[3,4]]}
  ]) assert.throws(() => normalizedObjects(wrap([object])));
  assert.throws(() => normalizedObjects(wrap([
    {id:'panel',kind:'rect',x:0,y:0,width:100,height:100,transform:{x:10,y:0}},
    {id:'edge',kind:'line',parentId:'panel',x1:0,y1:0,x2:100,y2:100}
  ])), /Ambiguous/);
  const {objects} = normalizedObjects(wrap([
    {id:'disc',kind:'circle',geometry:[100,100,20],onload:'evil'},
    {id:'bad',kind:'path',d:'M 0 0 <script>'},
    {id:'unknown',kind:'circle',cx:20,cy:20,r:10,fillToken:'url(evil)'}
  ]));
  for (const o of objects) assert.equal(vectorObject.safeParse(o).success,false);
  const dangling = normalizedObjects(wrap([{id:'disc',kind:'circle',parentId:'missing',geometry:[100,100,20]}])).objects;
  assert.equal(sceneSchema.safeParse({id:'scene',purpose:'Demo',estimatedSeconds:5,narration:[{id:'narr',text:'Demo'}],pronunciation:[],events:[],sourceRefs:[],visual:{mode:'vector',viewBox:[0,0,1000,1000],objects:dangling}}).success,false);
});
