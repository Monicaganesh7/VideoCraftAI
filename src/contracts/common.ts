import { z } from 'zod';

export const version = z.literal(1);
export const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/)
  .refine(s => !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(s), 'Reserved identifier');
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const timestamp = z.string().datetime();
export const count = z.number().int().nonnegative().safe();
export const seconds = z.number().finite().nonnegative();
export const words = (limit: number) => z.string().min(1).max(limit).refine(s => s.trim().length > 0);
export const artifact = z.object({
  path: z.string().regex(/^(plan\.json|approval\.json|plan-review\.html|timeline\.json|captions\.json|preview-frames\/(?:scene|frame)-[0-9]+\.png|output\.mp4|qa\.json|gemini-(?:request-[12]|response-[12]|report|model)\.json|groq-(?:request|response|report|model)\.json|speech-(?:request|response)\.json|speech\.json|production\.json|studio-props\.json|(?:visuals|alignment)\/[a-z][a-z0-9-]*\.json|audio\/[a-z][a-z0-9-]*\.mp3)$/),
  hash: digest, dependencyKey: digest
}).strict();
export const approvalSchema = z.object({ schemaVersion: version, planHash: digest, actor: id, timestamp, versionId: id }).strict();
export type Approval = z.infer<typeof approvalSchema>;
