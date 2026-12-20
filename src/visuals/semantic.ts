import {z} from 'zod';
import {id,words} from '../contracts/common.ts';

export const assetNames=['sun','cloud','water','landscape','house','solar-panel','battery','light-bulb','computer','smartphone','server','database','person','atom','particle','inverter','book','clock','semiconductor','photon'] as const;
export const assetName=z.enum(assetNames);
export const arrangement=z.enum(['hero','pair','journey','detail']);
const coordinate=z.number().finite().min(0).max(1000);
export const semanticObject=z.object({
 id,kind:z.literal('semantic'),asset:assetName,label:words(26).optional(),displayText:words(16).optional(),
 state:z.enum(['idle','active']).optional(),color:z.enum(['accent','secondary','warm','mist']).optional(),
 x:coordinate.optional(),y:coordinate.optional(),size:z.number().finite().min(100).max(860).optional(),
 rotate:z.number().finite().min(-180).max(180).optional(),opacity:z.number().min(0).max(1).optional()
}).strict();
export const connectorObject=z.object({
 id,kind:z.literal('connector'),from:id,to:id,text:words(18).optional(),
 style:z.enum(['energy','data','neutral']).optional()
}).strict();
export type SemanticObject=z.infer<typeof semanticObject>;
export type ConnectorObject=z.infer<typeof connectorObject>;
export type Arrangement=z.infer<typeof arrangement>;
export type Placement={x:number;y:number;size:number};

export function placeSemantics(objects:SemanticObject[],layout:Arrangement){
 const slots:Placement[]=layout==='journey'
   ? objects.length===2?[{x:315,y:250,size:370},{x:685,y:690,size:370}]:[{x:245,y:185,size:340},{x:735,y:470,size:340},{x:245,y:740,size:340}]
   : layout==='pair'?[{x:245,y:375,size:405},{x:755,y:585,size:405}]
   : objects.length===1?[{x:500,y:460,size:780}]:[{x:555,y:610,size:560},{x:240,y:190,size:315},{x:760,y:190,size:280}];
 if(!objects.length||objects.length>3)throw Error('Semantic scenes require one to three subjects');
 if(layout==='pair'&&objects.length!==2||layout==='journey'&&(objects.length<2||objects.length>3)||layout==='detail'&&objects.length!==1)
   throw Error('Arrangement does not match subject count');
 return new Map(objects.map((o,i)=>{
   const specified=[o.x,o.y,o.size].filter(v=>v!==undefined).length;
   if(specified!==0&&specified!==3)throw Error('Specify x, y and size together');
   const p=specified===3?{x:o.x!,y:o.y!,size:o.size!}:slots[i];
   if(!p||p.x-p.size/2<0||p.x+p.size/2>1000||p.y-p.size/2<0||p.y+p.size/2+(o.label?80:0)>1000)
     throw Error('Semantic placement exceeds canvas');
   return [o.id,p] as const;
 }));
}

export function labelLines(text:string){
 if(text.length<=14)return [text];
 const words=text.split(/\s+/);let best=0,score=Infinity;
 for(let i=1;i<words.length;i++){const a=words.slice(0,i).join(' '),b=words.slice(i).join(' ');const cost=Math.abs(a.length-b.length);if(cost<score){score=cost;best=i;}}
 return best?[words.slice(0,best).join(' '),words.slice(best).join(' ')]:[text];
}

export function semanticLabelFont(lines:string[]){
 return Math.min(44,Math.max(30,630/Math.max(1,...lines.map(l=>l.length))));
}
type Box={left:number;right:number;top:number;bottom:number};
export function semanticLabelBox(position:Placement,text:string):Box{
 const lines=labelLines(text),font=semanticLabelFont(lines),half=Math.max(...lines.map(l=>l.length))*.31*font;
 const baseline=position.y+position.size/2+28;
 return {left:position.x-half,right:position.x+half,top:baseline-font,bottom:baseline+(lines.length-1)*45+8};
}
// Keep connector text close to its route while avoiding the labels attached
// to subjects. Alternative positions are deterministic even during motion.
export function connectorLabelPosition(x:number,y:number,ux:number,uy:number,text:string,labels:Box[]){
 const half=text.length*.31*38;
 const candidates=[34,70,-34,-70,110,-110].map(distance=>({x:x+uy*distance,y:y-ux*distance}));
 const score=(p:{x:number;y:number})=>{
   const box={left:p.x-half,right:p.x+half,top:p.y-38,bottom:p.y+8};
   const outside=Math.max(0,16-box.left)+Math.max(0,box.right-984)+Math.max(0,16-box.top)+Math.max(0,box.bottom-984);
   const overlap=labels.reduce((sum,b)=>sum+Math.max(0,Math.min(box.right+10,b.right)-Math.max(box.left-10,b.left))*Math.max(0,Math.min(box.bottom+8,b.bottom)-Math.max(box.top-8,b.top)),0);
   return outside*10000+overlap;
 };
 return candidates.reduce((best,c)=>score(c)<score(best)?c:best,candidates[0]);
}
