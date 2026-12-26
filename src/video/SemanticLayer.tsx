import React from 'react';
import type {Scene} from '../contracts/plan.ts';
import type {compileSynthetic} from '../timing/synthetic.ts';
import {placeSemantics,labelLines,semanticLabelFont,semanticLabelBox,connectorLabelPosition} from '../visuals/semantic.ts';
import {motionAt} from '../visuals/motion.ts';
import {appearance} from '../visuals/appearance.ts';
import {SemanticArt,type IllustrationPalette} from './SemanticArt.tsx';

type Track=ReturnType<typeof compileSynthetic>['scenes'][number];

export function SemanticLayer({scene,track,frame,palette}:{scene:Scene;track:Track;frame:number;palette:IllustrationPalette}){
 if(scene.visual.mode!=='vector'||!scene.composition?.arrangement)return null;
 const objects=scene.visual.objects.filter(o=>o.kind==='semantic');
 const connections=scene.visual.objects.filter(o=>o.kind==='connector');
 const positions=placeSemantics(objects,scene.composition.arrangement);
 const p=palette,light=scene.composition.tone==='light';
 const ink=light?p.ink:p.light;
 const point=(id:string)=>{
   const pos=positions.get(id)!,motion=motionAt(id,track.beats??[],frame),state=appearance(id,track,frame);
   return {...pos,x:pos.x+motion.x+state.x,y:pos.y+motion.y+state.y};
 };
 const labelBoxes=objects.filter(o=>o.label).map(o=>semanticLabelBox(point(o.id),o.label!));
 return <g>
   {connections.map(c=>{
     const a=point(c.from),b=point(c.to),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
     if(length<1)return null;
     const ux=dx/length,uy=dy/length;
     const insetA=Math.min(a.size*.43,length*.35),insetB=Math.min(b.size*.43,length*.35);
     const x1=a.x+ux*insetA,y1=a.y+uy*insetA,x2=b.x-ux*insetB,y2=b.y-uy*insetB;
     const mx=(x1+x2)/2-uy*25,my=(y1+y2)/2+ux*25;
     const d=`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;
     const motion=motionAt(c.id,track.beats??[],frame),state=appearance(c.id,track,frame);
     const color=c.style==='energy'?p.warm:c.style==='data'?p.mist:ink;
     const label=connectorLabelPosition((x1+x2)/2,(y1+y2)/2,ux,uy,c.text??'',labelBoxes);
     const trace=motion.trace,travelX=(1-trace)**2*x1+2*(1-trace)*trace*mx+trace**2*x2,travelY=(1-trace)**2*y1+2*(1-trace)*trace*my+trace**2*y2;
     return <g key={c.id} opacity={state.opacity}>
       <path d={d} fill="none" stroke={color} strokeWidth="13" opacity=".13" strokeLinecap="round"/>
       <path d={d} fill="none" stroke={color} strokeWidth="3.5" strokeDasharray="7 10" opacity=".8"/>
       <path d={d} fill="none" stroke={color} strokeWidth="5" pathLength={1} strokeDasharray={`${trace} 1`} opacity={trace>.001?.95:0} strokeLinecap="round"/>
       <path d={`M ${x2-ux*20-uy*10} ${y2-uy*20+ux*10} L ${x2} ${y2} L ${x2-ux*20+uy*10} ${y2-uy*20-ux*10}`} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
       {motion.emphasis>0&&<g opacity={motion.emphasis}><circle cx={travelX} cy={travelY} r="24" fill={color} opacity=".18"/><circle cx={travelX} cy={travelY} r="10" fill={p.light} stroke={color} strokeWidth="4"/></g>}
       {c.text&&<text x={label.x} y={label.y} textAnchor="middle" fontSize="38" fontWeight="700" fill={ink} paintOrder="stroke" stroke={light?p.paper:p.ink} strokeWidth="7" strokeLinejoin="round">{c.text}</text>}
     </g>;
   })}
   {objects.map(o=>{
     const pos=positions.get(o.id)!,motion=motionAt(o.id,track.beats??[],frame),state=appearance(o.id,track,frame);
     const x=pos.x+motion.x+state.x,y=pos.y+motion.y+state.y,size=pos.size*motion.scale*state.scale;
     const labels=o.label?labelLines(o.label):[];
     const labelFont=semanticLabelFont(labels);
     return <g key={o.id} opacity={state.opacity*motion.opacity*(o.opacity??1)}>
       {motion.emphasis>0 && <circle cx={x} cy={y} r={pos.size*.49} fill={p.mist} opacity={motion.emphasis*.24}/>}
       <g transform={`translate(${x} ${y}) rotate(${(o.rotate??0)+state.rotation})`}>
         <svg x={-size/2} y={-size/2} width={size} height={size} overflow="visible"><SemanticArt object={o} palette={p} activation={motion.active}/></svg>
       </g>
       {labels.map((label,i)=><text key={i} x={x} y={y+pos.size/2+28+i*45} fontSize={labelFont} fontWeight="700" textAnchor="middle" fill={ink} paintOrder="stroke" stroke={light?p.paper:p.ink} strokeWidth="6" strokeLinejoin="round">{label}</text>)}
     </g>;
   })}
 </g>;
}
