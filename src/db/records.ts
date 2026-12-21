import 'server-only';
import { BSON, Long } from 'mongodb';
import { z } from 'zod';
import { draftSchema, inputSchema, planSchema, type InputConfig } from '../contracts/plan.ts';
import { digest } from '../contracts/common.ts';
import { key } from '../pipeline/hash.ts';
import { DatabaseError } from './config.ts';

export const recordLimit = 256 * 1024;
export const receiptLimit = 32 * 1024;
export const opaqueId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const text = (max: number, min = 0) => z.string().refine(s => [...s].length >= min && [...s].length <= max);
export const int = z.number().int().min(0).max(2147483647);
const revision = int.min(1);
const positiveLong = z.instanceof(Long).refine(n => n.greaterThanOrEqual(Long.ONE) && n.lessThanOrEqual(Long.fromNumber(Number.MAX_SAFE_INTEGER)));
export const voicePreset = inputSchema.shape.voicePreset;
export const timezone = text(100, 1).refine(zone => {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return !/^[+-]/.test(zone); } catch { return false; }
});
export const normalizedEmail = z.string().email().max(254).refine(email => email === email.trim().toLowerCase());
export const base = z.object({ _id: opaqueId, schemaVersion: z.literal(1), createdAt: z.date(), updatedAt: z.date() }).strict();
const owned = base.extend({ ownerId: opaqueId });
const projectOwned = owned.extend({ projectId: opaqueId });
const lease = z.object({ holder: opaqueId, until: z.date(), fence: positiveLong }).strict();

export const configSchema = z.object({
  topic: text(2000), notes: text(20000), script: text(20000), audience: text(200),
  category: z.enum(['educational', 'interesting_facts', 'motivational', 'storytelling']),
  targetSeconds: inputSchema.shape.targetSeconds, voicePreset,
  theme: z.enum(['clean_light', 'dark', 'vibrant']), captionPreset: inputSchema.shape.captionPreset
}).strict().refine(c => [...c.notes].length + [...c.script].length <= 20000, 'Combined notes and script exceed limit');
export type DraftConfig = z.infer<typeof configSchema>;

export function toEngineInput(value: DraftConfig): InputConfig {
  const c = configSchema.parse(value);
  if (!c.topic.trim() && !c.script.trim()) throw new DatabaseError('DB_RECORD_INVALID', 'A topic or script is required for planning.');
  return inputSchema.parse({
    schemaVersion: 1, topic: c.topic.trim() || 'User supplied script',
    ...(c.notes.trim() ? { notes: c.notes } : {}), ...(c.script.trim() ? { script: c.script } : {}),
    ...(c.audience.trim() ? { audience: c.audience } : {}),
    category: c.category === 'interesting_facts' ? 'interesting-facts' : c.category,
    targetSeconds: c.targetSeconds, voicePreset: c.voicePreset,
    theme: c.theme === 'clean_light' ? 'clean' : c.theme, captionPreset: c.captionPreset
  });
}

// Identity belongs to the surrounding application record; the engine-authored
// content retains its exact versioned schema and cross-scene/source checks.
export const engineContentSchema = draftSchema.superRefine((content, ctx) => {
  const checked = planSchema.safeParse({ ...content, ownerId: 'validation-owner', projectId: 'validation-project', versionId: 'validation-version', parentVersionId: null });
  if (!checked.success) for (const issue of checked.error.issues) ctx.addIssue(issue);
});
const fieldIssue = z.object({ path: text(300), code: text(80, 1), message: text(500, 1) }).strict();
const flags = z.object({ drafts: z.boolean(), generating: z.boolean(), ready: z.boolean(), scheduled: z.boolean(), published: z.boolean(), needsAttention: z.boolean() }).strict();
const validation = z.object({ valid: z.boolean(), issues: z.array(fieldIssue).max(100) }).strict();

export const accessSchema = base.extend({
  normalizedEmail, enabled: z.boolean(), provisionedUserId: opaqueId.optional(),
  provisioningState: z.enum(['pending', 'active', 'disabled']), operatorRef: text(200).optional(),
  invitationHash: digest.optional(), invitationExpiresAt: z.date().optional(),
  invitationConsumedAt: z.date().optional(), registrationClaim: lease.optional()
}).superRefine((r, ctx) => {
  if (r.provisioningState === 'active' && (!r.enabled || !r.provisionedUserId)) ctx.addIssue({ code: 'custom', message: 'Active access requires enabled linked user' });
  if (r.provisioningState === 'disabled' && r.enabled) ctx.addIssue({ code: 'custom', message: 'Disabled access cannot be enabled' });
  if (!!r.invitationHash !== !!r.invitationExpiresAt || (r.invitationConsumedAt && !r.invitationHash)) ctx.addIssue({ code: 'custom', message: 'Inconsistent invitation metadata' });
});
export const preferenceSchema = owned.extend({ revision, timezone, defaultVoicePreset: voicePreset });
export const projectSchema = owned.extend({
  title: text(100, 1).refine(s => s.trim().length > 0), revision, draftRevision: revision, contentRevision: positiveLong, conversationId: opaqueId,
  currentStoryboardId: opaqueId.optional(), latestReadyVideoId: opaqueId.optional(),
  selectedVideoId: opaqueId.optional(), activeJobId: opaqueId.optional(), deletedAt: z.date().nullable(), flags
});
export const draftRecordSchema = projectOwned.extend({
  revision, config: configSchema, editablePlan: engineContentSchema.nullable(),
  sourceStoryboardId: opaqueId.optional(), stale: z.boolean(), contentHash: digest,
  canonicalizationVersion: z.literal(1), validation
}).superRefine((r, ctx) => {
  if (r.contentHash !== key({ config: r.config, editablePlan: r.editablePlan })) ctx.addIssue({ code: 'custom', message: 'Draft content hash mismatch' });
  if (r.validation.valid && (!r.editablePlan || r.stale || r.validation.issues.length)) ctx.addIssue({code:'custom',message:'Draft is not ready for validation success'});
  if (!r.stale && r.editablePlan) {
    try {
      if (key(toEngineInput(r.config)) !== key(r.editablePlan.input)) throw Error();
    } catch { ctx.addIssue({code:'custom',message:'Draft input differs from the plan'}); }
  }
});
export const conversationSchema = projectOwned.extend({ kind: z.literal('project'), nextSequence: positiveLong });
const jsonValue: z.ZodType<unknown> = z.lazy(() => z.union([z.null(), z.boolean(), z.string(), z.number().finite(), z.array(jsonValue), z.record(jsonValue)]));
const jsonObject = z.record(jsonValue);
export const commandSchema = owned.extend({
  projectId: opaqueId.optional(), scope: text(300, 1), idempotencyKey: z.string().regex(/^[\x20-\x7e]{16,128}$/),
  requestHash: digest, state: z.literal('accepted'), responseStatus: int.min(200).max(299),
  responseBody: jsonObject, resourceIds: z.array(opaqueId).max(10)
});
export const rateBucketSchema = base.extend({ subjectHash: digest, action: text(80, 1), windowStart: z.date(), count: int, expiresAt: z.date() })
  .refine(r => r.expiresAt > r.windowStart, 'Rate window must expire after start');
export const migrationSchema = base.extend({
  migrationName: text(100, 1), checksum: digest, state: z.enum(['running', 'completed', 'failed']),
  checkpoint: z.object({ collection: text(100, 1) }).strict().optional(), lease: lease.optional(), errorCode: text(80, 1).optional()
}).refine(r => r.state !== 'running' || !!r.lease, 'Running migration requires a lease');

export type ProjectRecord = z.infer<typeof projectSchema>;
export type DraftRecord = z.infer<typeof draftRecordSchema>;
export type ConversationRecord = z.infer<typeof conversationSchema>;
export type PreferenceRecord = z.infer<typeof preferenceSchema>;
export type AccessRecord = z.infer<typeof accessSchema>;
export type CommandRecord = z.infer<typeof commandSchema>;
export type MigrationRecord = z.infer<typeof migrationSchema>;

export function validateRecord<T extends object>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new DatabaseError('DB_RECORD_INVALID', 'Record failed application validation.');
  const record = parsed.data;
  if (BSON.calculateObjectSize(record) > recordLimit ||
      ('responseBody' in record && BSON.calculateObjectSize({ responseBody: record.responseBody }) > receiptLimit))
    throw new DatabaseError('DB_RECORD_TOO_LARGE', 'Record exceeds the persisted size limit.');
  return record;
}
