import { z } from 'zod';
import { digest, timestamp } from '../contracts/common.ts';
import { workingPlanSchema } from '../contracts/plan.ts';
import { captionPreset, targetSeconds, voicePreset } from '../contracts/input-options.ts';
import { projectId } from './model.ts';

const plainText = (limit: number) => z.string().refine(value => value.isWellFormed() && [...value].length <= limit,
  `Use at most ${limit.toLocaleString('en-US')} characters of plain text.`);
const textFields = { topic: plainText(2000), notes: plainText(20000), script: plainText(20000), audience: plainText(200) };
const options = {
  category: z.enum(['educational', 'interesting_facts', 'motivational', 'storytelling']),
  targetSeconds, voicePreset, theme: z.enum(['clean_light', 'dark', 'vibrant']), captionPreset
};
const configFields = z.object({ ...textFields, ...options }).strict();
export const configSchema = configFields.refine(value => [...value.notes].length + [...value.script].length <= 20000, {
  path: ['script'], message: 'Use at most 20,000 characters across supporting notes and the existing script.'
});
export type DraftConfig = z.infer<typeof configSchema>;
export const draftFields = Object.keys(configFields.shape) as (keyof DraftConfig)[];
const revision = z.number().int().min(1).max(2147483647);
const configPatch = configFields.extend({ topic: z.string().trim().pipe(textFields.topic) }).partial()
  .refine(value => Object.keys(value).length > 0);
export const draftPatch = z.object({
  expectedRevision: revision,
  changes: z.object({ config: configPatch.optional(), editablePlan: workingPlanSchema.nullable().optional() }).strict()
    .refine(value => value.config !== undefined || value.editablePlan !== undefined)
}).strict();
export type DraftPatch = z.infer<typeof draftPatch>;

export const draftCheckpoint = z.object({ projectId, revision, config: configSchema, updatedAt: timestamp });
export type DraftCheckpoint = z.infer<typeof draftCheckpoint>;
export const workingDraft = draftCheckpoint.extend({
  editablePlan: workingPlanSchema.nullable(), sourceStoryboardId: projectId.nullable(), contentHash: digest,
  stale: z.boolean(), validation: z.object({ valid: z.boolean(), issues: z.array(z.object({
    path: z.string(), code: z.string(), message: z.string()
  })).max(100) })
});
export type WorkingDraft = z.infer<typeof workingDraft>;
export type EditablePlan = NonNullable<WorkingDraft['editablePlan']>;
export const draftPath = (id: string) => '/api/projects/' + encodeURIComponent(id) + '/draft';
// Recovery keeps invalid text as well, so a reload can restore input the API
// would reject. Limit storage separately from the accepted draft.
const localText = z.string().max(128_000);
export const localDraftConfig = z.object({
  topic: localText, notes: localText, script: localText, audience: localText, ...options
}).strict();

export function comparableConfig(config: DraftConfig): DraftConfig {
  return { ...config, topic: config.topic.trim() };
}
