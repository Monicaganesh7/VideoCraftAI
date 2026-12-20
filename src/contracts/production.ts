import {z} from 'zod';
import {artifact,digest,id,timestamp,version} from './common.ts';
export const productionSchema=z.object({
 schemaVersion:version, sourceRun:z.string(),planHash:digest,dependencyKey:digest,origin:z.enum(['elevenlabs','offline-test']),
 state:z.literal('ready-for-review'), startedAt:timestamp,finishedAt:timestamp,
 scenes:z.array(z.object({sceneId:id,inputHash:digest,audioHash:digest}).strict()).min(1),
 artifacts:z.array(artifact).min(1)
}).strict();
