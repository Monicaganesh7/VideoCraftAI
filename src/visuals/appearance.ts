import type {compileSynthetic} from '../timing/synthetic.ts';
type Track=ReturnType<typeof compileSynthetic>['scenes'][number];
export function appearance(id:string,track:Track,frame:number){
 const events=track.events.filter(e=>e.targetId===id).sort((a,b)=>a.start-b.start);
 let x=0,y=0,scale=1,rotation=0;
 let draw=events.some(e=>e.action==='draw')?0:1;
 let opacity=events[0]?.action==='reveal'?0:1,highlight=false;
 for(const e of events){
   if(frame<e.start)break;
   const progress=Math.min(1,(frame-e.start+1)/(e.end-e.start));
   const t=progress*progress*(3-2*progress);
   if(e.action==='translate'&&e.to){x=e.to.x*t;y=e.to.y*t;}
   else if(e.action==='pulse')scale=1+.14*Math.sin(Math.PI*progress*(e.cycles??1))**2;
   else if(e.action==='turn')rotation=90*t;
   else if(e.action==='draw')draw=t;
   else if(e.action==='highlight')highlight=frame<e.end;
   else opacity=e.action==='hide'?1-t:t;
 }
 return {opacity,highlight,x,y,scale,rotation,draw};
}
