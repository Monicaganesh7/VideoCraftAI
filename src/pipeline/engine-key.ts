import {readFile} from 'node:fs/promises';
import {hash,key} from './hash.ts';
const sources=['package-lock.json','src/video/Film.tsx','src/video/Editorial.tsx','src/video/SemanticArt.tsx','src/video/SemanticLayer.tsx','src/visuals/semantic.ts','src/video/index.tsx','src/video/gemini.tsx','src/timing/synthetic.ts','src/visuals/vector.ts','src/visuals/appearance.ts','src/visuals/motion.ts','src/contracts/plan.ts','src/pipeline/render.ts','src/pipeline/stills.ts','src/video/narrated.tsx','src/timing/narrated.ts','src/timing/cues.ts','src/timing/speech.ts','src/pipeline/narrated.ts'];
export const renderKey=(planHash:string,dependencies:string[])=>key({planHash,dependencies});
export async function engineKey(planHash:string){return renderKey(planHash,await Promise.all(sources.map(async p=>hash(await readFile(new URL('../../'+p,import.meta.url))))));}
