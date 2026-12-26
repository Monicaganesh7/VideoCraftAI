import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {fixture} from '../src/pipeline/fixture.ts';
import {compileSynthetic} from '../src/timing/synthetic.ts';
import {sceneSchema} from '../src/contracts/plan.ts';

// Node handles .ts directly. Compile JSX in this test process using the project compiler.
registerHooks({load(url,context,next){
 if(/\/(?:Film|Editorial|SemanticLayer|SemanticArt)\.tsx$/.test(url))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2024}}).outputText};
 return next(url,context);
}});
test('core visual layouts draw approved labels and vector primitives as React elements',async()=>{
 const {Diagram}=await import('../src/video/Film.tsx');
 const plan=await fixture('water-cycle'),scene=plan.scenes[0],track=compileSynthetic(plan).scenes[0];
 for(const component of ['AnimatedTitle','Summary','ProcessFlow','LabeledDiagram']){
 const parsed=sceneSchema.parse({...scene,visual:{...scene.visual,component}});
 const markup=renderToStaticMarkup(createElement(Diagram,{scene:parsed,track,frame:track.end-1}));
 assert.match(markup,/Liquid water/);
 if(component==='ProcessFlow'||component==='LabeledDiagram')assert.match(markup,/<line /);
 }
 const vector=sceneSchema.parse({...plan.scenes.at(-1)!,visual:{mode:'vector',viewBox:[0,0,1000,1000],objects:[
 {id:'group',kind:'group',transform:{x:10,y:20}},
 {id:'link',parentId:'group',kind:'path',d:'M0 0 L10 10 Z',fillToken:'accent'},
 {id:'box',kind:'rect',x:0,y:0,width:1,height:1,fillToken:'secondary'}]}});
 const markup=renderToStaticMarkup(createElement(Diagram,{scene:vector,track,frame:track.end-1}));
 assert.match(markup,/translate\(10 20\)/);assert.match(markup,/<path /);assert.match(markup,/<rect /);
});

test('editorial geometry preserves coordinates and layer order in SVG',async()=>{
 const {Diagram}=await import('../src/video/Film.tsx');
 const p=await fixture('water-atlas'),track=compileSynthetic(p).scenes[0];
 const scene=sceneSchema.parse({...p.scenes[0],events:[],visual:{mode:'vector',viewBox:[0,0,1000,1000],objects:[
 {id:'rim',kind:'ellipse',cx:250,cy:300,rx:90,ry:60,fillToken:'mist'},
 {id:'ridge',kind:'polygon',points:[[10,30],[150,80],[180,20]],fillToken:'deep'},
 {id:'edge',kind:'line',x1:10,y1:20,x2:80,y2:90,width:4,fillToken:'light'}]}});
 const html=renderToStaticMarkup(createElement(Diagram,{scene,track,frame:20}));
 assert.match(html,/<ellipse cx="250" cy="300" rx="90" ry="60"/);
 assert.match(html,/<polygon points="10,30 150,80 180,20"/);
 assert.ok(html.indexOf('<line')>html.indexOf('<polygon'));
});

test('narrated caption presets show only the active aligned word in highlight color',async()=>{
 const {EditorialCaption}=await import('../src/video/Editorial.tsx');
 const words=[{block:'line',offset:0,text:'One',start:1,end:3},{block:'line',offset:4,text:'two',start:3,end:5}];
 const markup=renderToStaticMarkup(createElement(EditorialCaption,{text:'One two',preset:'highlighted',words,frame:3}));
 assert.match(markup,/<span style="color:#ffce80">two<\/span>/);
 assert.doesNotMatch(markup,/<span style="color:#ffce80">One<\/span>/);
 assert.match(renderToStaticMarkup(createElement(EditorialCaption,{text:'One two',preset:'bold'})),/800 52px/);
});

test('all trusted semantic assets produce SVG artwork without remote resources',async()=>{
 const {SemanticArt}=await import('../src/video/SemanticArt.tsx');
 const {assetNames}=await import('../src/visuals/semantic.ts');
 const palette={ink:'#18243a',deep:'#274465',accent:'#0787a2',mist:'#c2eee4',warm:'#ffca82',secondary:'#f8875b',light:'#fff9ed',paper:'#eef5ef'};
 for(const asset of assetNames){
  const markup=renderToStaticMarkup(createElement(SemanticArt,{object:{id:'subject',kind:'semantic',asset},palette,activation:.7}));
  assert.match(markup,/<svg/);
  assert.ok((markup.match(/<(?:path|rect|circle|ellipse|line)/g)??[]).length>=2,asset);
  assert.doesNotMatch(markup,/https?:\/\/|<script|<image/);
 }
});

test('activation visibly changes a static illustration only during its cue',async()=>{
 const {Diagram}=await import('../src/video/Film.tsx');
 const plan=await fixture('api-premium');
 const scene=plan.scenes[1],track=compileSynthetic(plan).scenes[1];
 const beat=track.beats!.find(item=>item.preset==='activate')!;
 const staticSubject=sceneSchema.parse({...scene,visual:{...scene.visual,objects:scene.visual.objects.map(object=>
   object.id===beat.targetId?{...object,asset:'book',state:'idle'}:object)}});
 const draw=(frame:number)=>{
   const html=renderToStaticMarkup(createElement(Diagram,{scene:staticSubject,track,frame}));
   const width=html.match(/<svg [^>]*width="([\d.]+)"[^>]*><svg [^>]*aria-label="book"/);
   assert.ok(width);
   return Number(width[1]);
 };
 const before=draw(beat.start-1);
 assert.ok(draw(Math.floor((beat.start+beat.end)/2))>before);
 assert.equal(draw(beat.end),before);
});

test('editorial purpose has room to wrap above the headline without ellipsis',async()=>{
 const {EditorialScene}=await import('../src/video/Editorial.tsx');
 const plan=await fixture('api-premium'),track=compileSynthetic(plan).scenes[1];
 const scene={...plan.scenes[1],purpose:'Follow the request through the remote service'};
 const html=renderToStaticMarkup(createElement(EditorialScene,{scene,track,frame:track.start,title:plan.title,children:null}));
 assert.match(html,/Follow the request through the remote service/);
 assert.match(html,/text-wrap:balance/);
 assert.doesNotMatch(html,/text-overflow:ellipsis/);
});
