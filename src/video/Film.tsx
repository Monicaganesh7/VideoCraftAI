import React from 'react';
import {AbsoluteFill,useCurrentFrame,Audio,Sequence,staticFile} from 'remotion';
import type {Scene,StoryboardPlan} from '../contracts/plan.ts';
import {compileSynthetic} from '../timing/synthetic.ts';
import type {NarratedTimeline} from '../timing/narrated.ts';
import {SemanticLayer} from './SemanticLayer.tsx';
import {EditorialCaption, EditorialScene, ProcessGraphic, editorialPalette} from './Editorial.tsx';
import {motionAt, smooth, wipeProgress} from '../visuals/motion.ts';

const coastal={paper:'#fff7e7',ink:'#163e47',accent:'#248e96',secondary:'#ed9951',mist:'#acdbd4',deep:'#215f76',light:'#fffdf4',warm:'#ffd58c'};
const signal={paper:'#f2efe8',ink:'#20213f',accent:'#6652ca',secondary:'#d26744',mist:'#c7c2ed',deep:'#343363',light:'#ffffff',warm:'#ffc49c'};
const colors=(scene:Scene)=>scene.artDirection==='signal'?signal:coastal;
type Track=ReturnType<typeof compileSynthetic>['scenes'][number];
import {appearance} from '../visuals/appearance.ts';
export function Diagram({scene,track,frame}:{scene:Scene,track:Track,frame:number}){
 const instance=React.useId().replace(/[^-\w]/g,'');
 const palette=scene.composition?editorialPalette(scene):colors(scene),v=scene.visual;
 if(v.mode==='vector'){
   const scenePhase = smooth((frame - track.start) / Math.max(1, track.end - track.start - 1));
   const gradientId = (id: string) => `${instance}-${id}`;
   const primitives=v.objects.filter(o=>o.kind!=='semantic'&&o.kind!=='connector');
   const group=(parent?:string):React.ReactNode=>primitives.filter(o=>o.parentId===parent).map(o=>{
     const state=appearance(o.id,track,frame), t=o.transform;
     const motion=motionAt(o.id,track.beats ?? [],frame);
     const drift=o.kind==='group' && o.plane ? (o.plane==='far' ? 16 : -22) * scenePhase : 0;
     const fill=state.highlight?palette.secondary:'shade' in o && o.shade?`url(#${gradientId(o.id)})`:'fillToken' in o && o.fillToken?palette[o.fillToken]:palette.ink;
     const scale=state.scale*motion.scale;
     return <g key={o.id} style={scale!==1||state.rotation?{transformBox:"fill-box",transformOrigin:"center",scale:String(scale),rotate:`${state.rotation}deg`}:undefined} opacity={state.opacity*motion.opacity*(o.opacity??1)} fill={'hollow' in o&&o.hollow?'none':fill} stroke={'strokeToken' in o&&o.strokeToken?palette[o.strokeToken]:undefined} strokeWidth={'strokeWidth' in o?o.strokeWidth:undefined} strokeLinejoin="round" transform={`translate(${(t?.x??0)+state.x+motion.x+drift} ${(t?.y??0)+state.y+motion.y-drift*.35}) scale(${t?.scale??1})${t?.rotate?` rotate(${t.rotate})`:``}`}>
       {o.kind==='group'?group(o.id):o.kind==='circle'?<circle cx={o.cx} cy={o.cy} r={o.r}/>:o.kind==='polygon'?<polygon points={o.points.map(p=>p.join(',')).join(' ')}/>:o.kind==='line'?<line pathLength={1} strokeDasharray={state.draw<1?`${state.draw} 1`:undefined} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={fill} strokeWidth={o.width} strokeLinecap="round"/>:o.kind==='ellipse'?<ellipse cx={o.cx} cy={o.cy} rx={o.rx} ry={o.ry}/>:o.kind==='rect'?<rect rx={o.rx} x={o.x} y={o.y} width={o.width} height={o.height}/>:o.kind==='path'?<path d={o.d} fill={state.draw<1||o.hollow?"none":fill} stroke={state.draw<1?fill:o.strokeToken?palette[o.strokeToken]:undefined} strokeWidth={o.strokeWidth??6} pathLength={1} strokeDasharray={state.draw<1?`${state.draw} 1`:undefined}/>:<text x={o.x??100} y={o.y??500} fontSize={44}>{o.text}</text>}
     </g>;
   });
   const shaded=primitives.filter(o=>'shade' in o && o.shade);
   return <svg viewBox="0 0 1000 1000" fontFamily={scene.composition ? 'Arial, sans-serif' : undefined}>
     {shaded.length>0 && <defs>{shaded.map(o=>'shade' in o && o.shade && <linearGradient key={o.id} id={gradientId(o.id)} x2="76%" y2="100%">
       <stop stopColor={palette[o.fillToken]}/><stop offset="1" stopColor={palette[o.shade]}/>
     </linearGradient>)}</defs>}
     {group()}
     <SemanticLayer scene={scene} track={track} frame={frame} palette={palette}/>
   </svg>;
 }
 if(scene.composition)return <ProcessGraphic scene={scene} track={track} frame={frame}/>;
 const labels=v.objects.filter(o=>o.kind==='label');
 if(labels.length>8||labels.some(l=>l.text.length>32))throw Error('Label exceeds component layout');
 if(v.component==='AnimatedTitle'||v.component==='Summary'){
   const title=v.component==='AnimatedTitle';
   return <div style={{display:'grid',gap:32,marginTop:110}}>{labels.map((label,i)=>{
     const state=appearance(label.id,track,frame);
     const intro=Math.min(1,(frame-track.start+1)/15);
     return <div key={label.id} style={{opacity:state.opacity*intro,transform:'translateY('+((1-intro)*30)+'px)',
       borderLeft:title?undefined:'10px solid '+palette.accent,padding:32,
       color:state.highlight?palette.secondary:palette.ink,fontSize:title&&i===0?88:54,fontWeight:title?700:500}}>{label.text}</div>;
   })}</div>;
 }
 const vertical=['ProcessFlow','StepSequence','LabeledDiagram'].includes(v.component);
 const position=(id:string)=>{
   const i=labels.findIndex(l=>l.id===id);
   if(i<0)throw Error('Arrow endpoint must be a label');
   return {x:v.component==='LabeledDiagram'?(i%2?620:380):500,y:120+760*(i+.5)/Math.max(1,labels.length)};
 };
 return <svg viewBox="0 0 1000 1000">
 <defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 L10 5 L0 10Z" fill={palette.accent}/></marker></defs>
 {v.objects.map(o=>{const state=appearance(o.id,track,frame);
 if(o.kind==='arrow'){const a=position(o.from),b=position(o.to),sign=Math.sign(b.y-a.y);return <line key={o.id} pathLength={1} strokeDasharray={state.draw<1?`${state.draw} 1`:undefined} x1={a.x} y1={a.y+50*sign} x2={b.x} y2={b.y-55*sign} stroke={state.highlight?palette.secondary:palette.accent} strokeWidth={10} opacity={state.opacity} markerEnd="url(#head)"/>;}
 const {x,y}=position(o.id);
 return <g key={o.id} opacity={state.opacity}><circle cx={x-280} cy={y} r={18} fill={state.highlight?palette.secondary:palette.accent}/><path d={`M ${x-245} ${y+40} h 490`} stroke={palette.mist} strokeWidth={4}/><text x={x} y={y+16} textAnchor="middle" fontSize={Math.min(48,960/o.text.length)} fill={palette.ink}>{o.text}</text></g>;
 })}</svg>;
}
export function Film({plan,narrated}:{plan:StoryboardPlan;narrated?:NarratedTimeline}) {
 const timeline=React.useMemo(()=>narrated??compileSynthetic(plan),[plan,narrated]);
 return <AbsoluteFill><FrameVisual plan={plan} timeline={timeline}/>{narrated?.scenes.map(scene=><Sequence key={scene.sceneId} from={scene.start} durationInFrames={scene.end-scene.start}><Audio src={staticFile(scene.audio)}/></Sequence>)}</AbsoluteFill>;
}
function FrameVisual({plan,timeline}:{plan:StoryboardPlan;timeline:NarratedTimeline|ReturnType<typeof compileSynthetic>}){
 const frame=useCurrentFrame();
 const i=timeline.scenes.findIndex(s=>frame>=s.start&&frame<s.end),track=timeline.scenes[i],scene=plan.scenes[i];
 const caption=track.captions.find(c=>frame>=c.start&&frame<c.end);
 const captionProps={text:caption?.text,preset:plan.input.captionPreset,words:caption&&'words' in caption?caption.words as import('../timing/cues.ts').FrameWord[]:caption?track.words.filter(w=>w.start>=caption.start&&w.end<=caption.end):undefined,frame};
 if (scene.composition) {
   const previous = plan.scenes[i-1];
   const previousTrack = timeline.scenes[i-1];
   const wipe = scene.composition.transition === 'wipe' && previous?.composition
     ? wipeProgress(frame, track.start, track.end) : 1;
   const edge = wipe * 120 - 10;
   const clip = wipe === 1 ? undefined : `polygon(0 0, ${edge + 10}% 0, ${edge - 10}% 100%, 0 100%)`;
   return <AbsoluteFill>
     {wipe < 1 && <EditorialScene scene={previous} track={previousTrack} frame={previousTrack.end-1} title={plan.title}>
       <Diagram scene={previous} track={previousTrack} frame={previousTrack.end-1}/>
     </EditorialScene>}
     <AbsoluteFill style={{clipPath:clip}}>
       <EditorialScene scene={scene} track={track} frame={frame} title={plan.title}>
         <Diagram scene={scene} track={track} frame={frame}/>
       </EditorialScene>
     </AbsoluteFill>
     <EditorialCaption {...captionProps}/>
   </AbsoluteFill>;
 }
 const palette=colors(scene);
 return <AbsoluteFill style={{background:palette.paper,color:palette.ink,fontFamily:'Arial, sans-serif',padding:'125px 78px'}}>
 <div style={{fontSize:32,fontWeight:700,letterSpacing:2,textTransform:"uppercase",borderTop:"5px solid "+palette.ink,paddingTop:20,color:palette.ink}}>{plan.title} · {i+1}/{timeline.scenes.length}</div>
 <h1 style={{fontFamily:'Georgia, serif',fontSize:Math.min(116,Math.max(64,1750/scene.purpose.length)),lineHeight:1.01,letterSpacing:-3,margin:'42px 0 32px'}}>{scene.purpose}</h1>
 <div style={{position:"absolute",top:465,left:50,right:50}}><Diagram scene={scene} track={track} frame={frame}/></div>
 {timeline.source==='synthetic-silent-fixture'?<div style={{position:'absolute',bottom:170,left:78,right:78,padding:"30px 36px",borderLeft:"12px solid "+palette.secondary,background:palette.ink,color:palette.light,fontSize:52,lineHeight:1.12,fontWeight:600}}>{caption?.text}</div>:<EditorialCaption {...captionProps}/>}
 </AbsoluteFill>;
}
