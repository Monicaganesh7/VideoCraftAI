import {z} from 'zod';
import {semanticObject,connectorObject} from './semantic.ts';
import {id,words} from '../contracts/common.ts';
const coord=z.number().finite().min(0).max(1000);
const shift=z.number().finite().min(-1000).max(1000);
const base=z.object({id,opacity:z.number().min(0).max(1).optional(),parentId:id.optional(),transform:z.object({x:shift,y:shift,rotate:z.number().min(-360).max(360).optional(),scale:z.number().min(.1).max(4).optional()}).strict().optional()});
const fillToken=z.enum(['accent','secondary','ink','paper','mist','deep','light','warm']);
const surface = base.extend({ fillToken, shade: fillToken.optional(),strokeToken:fillToken.optional(),strokeWidth:z.number().positive().max(30).optional(),hollow:z.literal(true).optional() });
export function validPath(d:string){
  // Absolute commands only, with an explicit command for each segment.
  const tokens=d.match(/[MLQCZ]|-?\d+(?:\.\d+)?|[^\s,]/g)??[];
  if(tokens[0]!=='M'||tokens.length>800)return false;
  const arity:Record<string,number>={M:2,L:2,Q:4,C:6,Z:0};
  for(let i=0;i<tokens.length;){
    const n=arity[tokens[i++]];
    if(n===undefined)return false;
    for(let j=0;j<n;j++){const v=tokens[i++];if(!v||!/^\d+(?:\.\d+)?$/.test(v)||Number(v)>1000)return false;}
  }
  return !/(^|[A-Z,])\s*,|,\s*($|[A-Z])/.test(d);
}
export const vectorObject=z.discriminatedUnion('kind',[
  semanticObject,connectorObject,
  base.extend({kind:z.literal('group'), plane:z.enum(['far','near']).optional()}).strict(),
  surface.extend({kind:z.literal('circle'),cx:coord,cy:coord,r:coord.positive()}).strict(),
  surface.extend({kind:z.literal('ellipse'),cx:coord,cy:coord,rx:coord.positive(),ry:coord.positive()}).strict(),
  base.extend({kind:z.literal('line'),x1:coord,y1:coord,x2:coord,y2:coord,width:z.number().positive().max(40),fillToken}).strict(),
  surface.extend({kind:z.literal('polygon'),points:z.array(z.tuple([coord,coord])).min(3).max(60)}).strict(),
  surface.extend({kind:z.literal('rect'),rx:coord.optional(),x:coord,y:coord,width:coord.positive(),height:coord.positive()}).strict(),
  surface.extend({kind:z.literal('path'),d:z.string().max(4000).refine(validPath)}).strict(),
  base.extend({kind:z.literal('label'),fillToken:fillToken.optional(),text:words(160),x:coord.optional(),y:coord.optional()}).strict()
]);
