import 'server-only';
import { Long, type Document, type IndexDescription } from 'mongodb';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { draftSchema } from '../contracts/plan.ts';
import { recordLimit, receiptLimit, voicePreset } from './records.ts';

type Shape = Record<string, Document>;
export type CollectionDefinition = { name: string; validator: Document; indexes: IndexDescription[] };
const str = (maxLength: number, minLength = 0): Document => ({ bsonType: 'string', minLength, maxLength });
const id = { ...str(128, 1), pattern: '^[A-Za-z0-9_-]+$' };
const hash = { bsonType: 'string', pattern: '^[a-f0-9]{64}$' };
const date = { bsonType: 'date' };
const bool = { bsonType: 'bool' };
const int = (minimum = 0, maximum = 2147483647): Document => ({ bsonType: 'int', minimum, maximum });
const positiveLong = { bsonType: 'long', minimum: 1, maximum: Long.fromNumber(Number.MAX_SAFE_INTEGER) };
const choice = (...values: (string | number | boolean)[]) => ({ enum: values });
const list = (items: Document, maxItems: number) => ({ bsonType: 'array', items, maxItems });
const obj = (properties: Shape, optional: string[] = []): Document => ({
  bsonType: 'object', required: Object.keys(properties).filter(k => !optional.includes(k)),
  additionalProperties: false, properties
});
const base = { _id: id, schemaVersion: { ...int(1, 1) }, createdAt: date, updatedAt: date };
const owned = { ...base, ownerId: id };
const projectOwned = { ...owned, projectId: id };
const lease = obj({ holder: id, until: date, fence: positiveLong });
const preset = choice(...voicePreset.options);
const config = obj({
  topic: str(2000), notes: str(20000), script: str(20000), audience: str(200),
  category: choice('educational', 'interesting_facts', 'motivational', 'storytelling'),
  targetSeconds: choice(30, 60, 90), voicePreset: preset,
  theme: choice('clean_light', 'dark', 'vibrant'), captionPreset: choice('minimal', 'bold', 'highlighted')
});
const flags = obj({ drafts: bool, generating: bool, ready: bool, scheduled: bool, published: bool, needsAttention: bool });
const issue = obj({ path: str(300), code: str(80, 1), message: str(500, 1) });

// MongoDB implements a subset of draft-4 JSON Schema. Expand Zod's nested
// registry without references and translate only the known incompatible keywords.
function mongoJsonSchema(schema: Document): Document {
  const result: Document = {};
  for (const [name, value] of Object.entries(schema)) {
    switch (name) {
      case '$schema': break;
      case 'const': result.enum = [value]; break;
      case 'type':
        if (value === 'integer') result.bsonType = ['int', 'long'];
        else result.type = value;
        break;
      case 'exclusiveMinimum': result.minimum = value; result.exclusiveMinimum = true; break;
      case 'exclusiveMaximum': result.maximum = value; result.exclusiveMaximum = true; break;
      case 'properties':
        result.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mongoJsonSchema(v as Document)]));
        break;
      case 'items': result.items = Array.isArray(value) ? value.map(mongoJsonSchema) : mongoJsonSchema(value); break;
      case 'anyOf': case 'oneOf': case 'allOf': result[name] = value.map(mongoJsonSchema); break;
      case 'additionalProperties': case 'additionalItems': result[name] = typeof value === 'object' ? mongoJsonSchema(value) : value; break;
      case 'required': case 'enum': case 'minimum': case 'maximum': case 'minLength': case 'maxLength':
      case 'minItems': case 'maxItems': case 'pattern': case 'description': case 'multipleOf': case 'minProperties': case 'maxProperties':
        result[name] = value; break;
      default: throw Error('Unsupported engine structural schema keyword: ' + name);
    }
  }
  return result;
}
const engineContent = mongoJsonSchema(zodToJsonSchema(draftSchema, { $refStrategy: 'none' }));
const index = (name: string, key: Record<string, 1 | -1>, options: Omit<IndexDescription, 'name' | 'key'> = {}): IndexDescription => ({ name, key, ...options });
function define(name: string, schema: Document, indexes: IndexDescription[], conditions: Document[] = []): CollectionDefinition {
  return {
    name, indexes,
    validator: { $and: [
      { $jsonSchema: schema },
      { $expr: { $lte: [{ $bsonSize: '$$ROOT' }, recordLimit] } },
      ...conditions
    ] }
  };
}

export const migrationDefinition = define('schemaMigrations', obj({
  ...base, migrationName: str(100, 1), checksum: hash, state: choice('running', 'completed', 'failed'),
  checkpoint: obj({ collection: str(100, 1) }), lease, errorCode: str(80, 1)
}, ['checkpoint', 'lease', 'errorCode']), [index('migration_name', { migrationName: 1 }, { unique: true })], [
  { $or: [{ state: { $ne: 'running' } }, { lease: { $exists: true } }] }
]);

export const foundationDefinitions: CollectionDefinition[] = [
  define('internalAccess', obj({
    ...base, normalizedEmail: { ...str(254, 1), pattern: '^[^\\s@A-Z]+@[^\\s@A-Z]+\\.[^\\s@A-Z]+$' },
    enabled: bool, provisionedUserId: id, provisioningState: choice('pending', 'active', 'disabled'),
    operatorRef: str(200), invitationHash: hash, invitationExpiresAt: date, invitationConsumedAt: date, registrationClaim: lease
  }, ['provisionedUserId', 'operatorRef', 'invitationHash', 'invitationExpiresAt', 'invitationConsumedAt', 'registrationClaim']), [
    index('access_email', { normalizedEmail: 1 }, { unique: true }),
    index('invitation_hash', { invitationHash: 1 }, { unique: true, partialFilterExpression: { invitationHash: { $type: 'string' } } }),
    index('access_user', { provisionedUserId: 1 }, { unique: true, partialFilterExpression: { provisionedUserId: { $type: 'string' } } })
  ], [
    { $or: [{ provisioningState: { $ne: 'active' } }, { enabled: true, provisionedUserId: { $type: 'string' } }] },
    { $or: [{ provisioningState: { $ne: 'disabled' } }, { enabled: false }] },
    { $or: [{ invitationHash: { $exists: true }, invitationExpiresAt: { $exists: true } }, { invitationHash: { $exists: false }, invitationExpiresAt: { $exists: false }, invitationConsumedAt: { $exists: false } }] }
  ]),
  define('preferences', obj({ ...owned, revision: int(1), timezone: str(100, 1), defaultVoicePreset: preset }), [
    index('preference_owner', { ownerId: 1 }, { unique: true })
  ]),
  define('projects', obj({
    ...owned, title: { ...str(100, 1), pattern: '\\S' }, revision: int(1), draftRevision: int(1),
    contentRevision: positiveLong, conversationId: id, currentStoryboardId: id, latestReadyVideoId: id,
    selectedVideoId: id, activeJobId: id, deletedAt: { bsonType: ['date', 'null'] }, flags
  }, ['currentStoryboardId', 'latestReadyVideoId', 'selectedVideoId', 'activeJobId']), [
    index('project_list', { ownerId: 1, deletedAt: 1, updatedAt: -1, _id: -1 })
  ]),
  define('drafts', obj({
    ...projectOwned, revision: int(1), config, editablePlan: { anyOf: [engineContent, { bsonType: 'null' }] },
    sourceStoryboardId: id, stale: bool, contentHash: hash, canonicalizationVersion: int(1, 1),
    validation: obj({ valid: bool, issues: list(issue, 100) })
  }, ['sourceStoryboardId']), [index('draft_owner_project', { ownerId: 1, projectId: 1 }, { unique: true })], [
    { $expr: { $lte: [{ $add: [{ $strLenCP: '$config.notes' }, { $strLenCP: '$config.script' }] }, 20000] } },
    { $or: [{ 'validation.valid': false }, { editablePlan: { $type: 'object' }, stale: false, 'validation.issues': { $size: 0 } }] }
  ]),
  define('conversations', obj({ ...projectOwned, kind: choice('project'), nextSequence: positiveLong }), [
    index('conversation_project', { ownerId: 1, projectId: 1, kind: 1 }, { unique: true })
  ]),
  define('commands', obj({
    ...owned, projectId: id, scope: str(300, 1), idempotencyKey: { ...str(128, 16), pattern: '^[\\x20-\\x7e]+$' },
    requestHash: hash, state: choice('accepted'), responseStatus: int(200, 299), responseBody: { bsonType: 'object' },
    resourceIds: list(id, 10)
  }, ['projectId']), [
    index('command_key', { ownerId: 1, scope: 1, idempotencyKey: 1 }, { unique: true }),
    index('command_cleanup', { ownerId: 1, projectId: 1, _id: 1 })
  ], [{ $expr: { $lte: [{ $bsonSize: { responseBody: '$responseBody' } }, receiptLimit] } }]),
  define('rateLimitBuckets', obj({
    ...base, subjectHash: hash, action: str(80, 1), windowStart: date, count: int(), expiresAt: date
  }), [
    index('rate_bucket', { subjectHash: 1, action: 1, windowStart: 1 }, { unique: true }),
    index('rate_expiry', { expiresAt: 1 }, { expireAfterSeconds: 0 })
  ], [{ $expr: { $gt: ['$expiresAt', '$windowStart'] } }])
];

// F05 installs only the cleanup variant. Later job types extend these validators
// through a new migration, preserving already accepted deletion commands.
export const projectCleanupDefinitions: CollectionDefinition[] = [
  define('jobs', obj({
    ...projectOwned, type: choice('cleanup'), state: choice('queued', 'succeeded'),
    revision: int(1), stage: choice('queued', 'cleanup'), executionAttempt: int(1),
    inputSnapshot: obj({ projectId: id }), inputHash: hash, deadlineAt: date,
    progress: { bsonType: 'object', maxProperties: 0 },
    result: obj({ kind: choice('cleanup'), externalOutcomePending: choice(false) }), finishedAt: date
  }, ['result', 'finishedAt']), [
    index('job_project', { ownerId: 1, projectId: 1, createdAt: -1, _id: -1 }),
    index('job_deadline', { state: 1, deadlineAt: 1, _id: 1 })
  ], [
    { $expr: { $eq: ['$projectId', '$inputSnapshot.projectId'] } },
    { $or: [
      { state: 'queued', stage: 'queued', finishedAt: { $exists: false }, result: { $exists: false } },
      { state: 'succeeded', stage: 'cleanup', finishedAt: { $type: 'date' }, result: { $type: 'object' } }
    ] }
  ]),
  define('outbox', obj({
    ...projectOwned, eventId: id, aggregateId: id, eventType: choice('project.cleanup'),
    payloadIds: obj({ jobId: id, projectId: id }), state: choice('pending', 'sent'),
    attempts: int(), availableAt: date, sentAt: date
  }, ['sentAt']), [
    index('outbox_event', { eventId: 1 }, { unique: true }),
    index('outbox_due', { state: 1, availableAt: 1, _id: 1 })
  ], [
    { $expr: { $and: [{ $eq: ['$aggregateId', '$payloadIds.jobId'] }, { $eq: ['$projectId', '$payloadIds.projectId'] }] } },
    { $or: [{ state: 'pending', sentAt: { $exists: false } }, { state: 'sent', sentAt: { $type: 'date' } }] }
  ])
];

const brainstormSuggestion = obj({ id, topic: str(2000, 1), hook: str(500, 1), angle: str(500, 1), takeaway: str(500, 1) });
function voiceSampleDefinition(...accents: string[]) {
  return define('voiceSamples', obj({ ...base, preset, voiceConfigurationHash: hash, label: str(100, 1), accent: choice(...accents), objectKey: str(1024, 1),
    sha256: hash, bytes: positiveLong, contentType: choice('audio/mpeg'), enabled: bool, rightsConfigurationVersion: str(100, 1)
  }), [index('sample_preset', { preset: 1, voiceConfigurationHash: 1 }, { unique: true })]);
}
export const narrationSampleDefinition = voiceSampleDefinition('Indian English', 'American English');
const safeError = obj({ code: str(80, 1), message: str(500, 1), retryable: bool, correlationId: id });
const brainstormJob = define('jobs', obj({
  ...projectOwned, type: choice('brainstorm'), state: choice('queued', 'running', 'succeeded', 'failed', 'needs_input', 'cancelled'),
  revision: int(1), stage: choice('queued', 'planning', 'finalize'), executionAttempt: int(1), activeSlot: choice(true),
  inputSnapshot: obj({ sourceDraftRevision: int(1), config, prompt: str(2000, 1), conversationId: id,
    context: list(obj({ role: choice('user', 'assistant'), text: str(12000, 1) }), 8), model: str(100, 1), mode: choice('live', 'fixture'), promptVersion: int(1, 1) }),
  inputHash: hash, deadlineAt: date, progress: { bsonType: 'object', maxProperties: 0 },
  result: obj({ kind: choice('ideas'), suggestions: { ...list(brainstormSuggestion, 5), minItems: 3 } }), error: safeError, finishedAt: date
}, ['activeSlot', 'result', 'error', 'finishedAt']), [], [
  { $or: [
    { state: { $in: ['queued', 'running'] }, activeSlot: true, finishedAt: { $exists: false }, result: { $exists: false }, error: { $exists: false } },
    { state: 'succeeded', activeSlot: { $exists: false }, finishedAt: { $type: 'date' }, result: { $type: 'object' }, error: { $exists: false } },
    { state: { $in: ['failed', 'needs_input', 'cancelled'] }, activeSlot: { $exists: false }, finishedAt: { $type: 'date' }, result: { $exists: false }, error: { $type: 'object' } }
  ] }
]);
const brainstormEvent = define('outbox', obj({
  ...projectOwned, eventId: id, aggregateId: id, eventType: choice('brainstorm.requested'),
  payloadIds: obj({ jobId: id, projectId: id }), state: choice('pending', 'sent'), attempts: int(), availableAt: date, sentAt: date
}, ['sentAt']), [], [
  { $expr: { $and: [{ $eq: ['$aggregateId', '$payloadIds.jobId'] }, { $eq: ['$projectId', '$payloadIds.projectId'] }] } },
  { $or: [{ state: 'pending', sentAt: { $exists: false } }, { state: 'sent', sentAt: { $type: 'date' } }] }
]);

// Retain the exact F05 definitions/checksum; 004 explicitly upgrades the two validators.
export const ideaDefinitions: CollectionDefinition[] = [
  { ...projectCleanupDefinitions[0], validator: { $or: [projectCleanupDefinitions[0].validator, brainstormJob.validator] }, indexes: [
    ...projectCleanupDefinitions[0].indexes, index('job_active_project', { ownerId: 1, projectId: 1, activeSlot: 1 }, { unique: true, partialFilterExpression: { activeSlot: true } })
  ] },
  { ...projectCleanupDefinitions[1], validator: { $or: [projectCleanupDefinitions[1].validator, brainstormEvent.validator] } },
  define('messages', obj({ ...projectOwned, conversationId: id, sequence: positiveLong, role: choice('user', 'assistant'), text: str(12000, 1),
    sourceStoryboardId: id, sourceVideoId: id, jobId: id, messageKey: str(100, 1)
  }, ['sourceStoryboardId', 'sourceVideoId', 'jobId', 'messageKey']), [
    index('message_sequence', { ownerId: 1, projectId: 1, conversationId: 1, sequence: 1 }, { unique: true }),
    index('message_once', { jobId: 1, messageKey: 1 }, { unique: true, partialFilterExpression: { jobId: { $type: 'string' }, messageKey: { $type: 'string' } } })
  ]),
  define('jobStages', obj({ ...projectOwned, jobId: id, stageKey: choice('plan'), state: choice('request_started', 'succeeded', 'failed', 'outcome_unknown', 'cancelled'),
    fingerprint: hash, currentAttemptId: id, fence: positiveLong, lease, artifactIds: list(id, 30), error: safeError
  }, ['lease', 'error']), [index('stage_logical', { jobId: 1, stageKey: 1 }, { unique: true }), index('stage_recovery', { state: 1, 'lease.until': 1 }), index('stage_owner', { ownerId: 1, projectId: 1, _id: 1 })]),
  define('stageAttempts', obj({ ...projectOwned, jobId: id, stageId: id, attemptNumber: int(1), fence: positiveLong, fingerprint: hash,
    state: choice('request_started', 'succeeded', 'failed', 'outcome_unknown', 'cancelled'), outputKeys: list(str(1024, 1), 30), artifactIds: list(id, 30),
    startedAt: date, finishedAt: date, error: safeError, usage: { bsonType: 'object', additionalProperties: false, properties: { inputTokens: int(), outputTokens: int(), totalTokens: int() } }
  }, ['finishedAt', 'error', 'usage']), [index('attempt_sequence', { stageId: 1, attemptNumber: 1 }, { unique: true }), index('attempt_owner', { ownerId: 1, projectId: 1, _id: 1 })]),
  voiceSampleDefinition('Indian English'),
  define('mediaGrants', obj({ ...owned, assetId: id, tokenHash: hash, purpose: choice('voice_sample'), expiresAt: date, revokedAt: date
  }, ['revokedAt']), [index('grant_token', { tokenHash: 1 }, { unique: true }), index('grant_expiry', { expiresAt: 1 }, { expireAfterSeconds: 0 }), index('grant_revoke', { ownerId: 1, revokedAt: 1 })])
];

const oldGrants = ideaDefinitions.find(definition => definition.name === 'mediaGrants')!;
export const mediaDefinitions = [
  define('assets', obj({ ...projectOwned, kind: choice('audio','alignment','timeline','captions','thumbnail','preview','video','qa','provider_response'),
    originVideoId: id, originJobId: id, originAttemptId: id, versionId: id, objectKey: str(1024, 1),
    state: choice('staging','ready','deleting','deleted'), sha256: hash, bytes: positiveLong,
    contentType: choice('audio/mpeg','application/json','image/png','video/mp4'), producerFingerprint: hash,
    metadata: { bsonType: 'object', additionalProperties: false, properties: { rightsConfigurationVersion: str(100, 1) } }, readyAt: date
  }, ['originVideoId','readyAt']), [
    index('asset_key', { objectKey: 1 }, { unique: true }),
    index('asset_reuse', { ownerId: 1, projectId: 1, kind: 1, producerFingerprint: 1, state: 1 }),
    index('asset_cleanup', { ownerId: 1, projectId: 1, state: 1, _id: 1 })
  ], [{ $or: [{ state: { $ne: 'ready' } }, { readyAt: { $exists: true } }] }]),
  { ...define('mediaGrants', obj({ ...owned, projectId: id, assetId: id, tokenHash: hash,
    purpose: choice('voice_sample','preview','download'), expiresAt: date, revokedAt: date
  }, ['revokedAt','projectId']), [...oldGrants.indexes, index('grant_project', { ownerId: 1, projectId: 1, revokedAt: 1 })],
  [{ $or: [{ purpose: 'voice_sample', projectId: { $exists: false } }, { purpose: { $ne: 'voice_sample' }, projectId: { $exists: true } }] }]),
    previousValidator: oldGrants.validator },
  define('mediaNonces', obj({ ...base, expiresAt: date }), [index('nonce_expiry', { expiresAt: 1 }, { expireAfterSeconds: 0 })]),
  define('mediaUsage', obj({ ...base, bytes: int(), writes: int(), reads: int() }), [index('media_usage_updated', { updatedAt: 1 })])
];

const storyboardSnapshot = obj({
  sourceDraftRevision: int(1), config, context: list(obj({ role: choice('user', 'assistant'), text: str(12000, 1) }), 8),
  model: str(100, 1), mode: choice('live', 'fixture'), promptVersion: choice('storyboard-v1'),
  registryVersion: choice('semantic-v1'), permitHash: hash, parentId: id
}, ['permitHash', 'parentId']);
const storyboardJob = define('jobs', obj({
  ...projectOwned, type: choice('storyboard'), state: choice('queued', 'running', 'succeeded', 'failed', 'needs_input', 'cancelled'),
  revision: int(1), stage: choice('queued', 'planning', 'finalize'), executionAttempt: int(1, 1), activeSlot: choice(true),
  inputSnapshot: storyboardSnapshot, inputHash: hash, deadlineAt: date, progress: { bsonType: 'object', maxProperties: 0 },
  result: obj({ kind: choice('storyboard'), storyboardId: id, requiresApply: choice(true) }), error: safeError, finishedAt: date
}, ['activeSlot', 'result', 'error', 'finishedAt']), [], [
  { $expr: { $lte: [{ $bsonSize: '$inputSnapshot' }, 128 * 1024] } },
  { $or: [
    { state: 'queued', stage: 'queued', activeSlot: true, finishedAt: { $exists: false }, result: { $exists: false }, error: { $exists: false } },
    { state: 'running', stage: 'planning', activeSlot: true, finishedAt: { $exists: false }, result: { $exists: false }, error: { $exists: false } },
    { state: 'succeeded', stage: 'finalize', activeSlot: { $exists: false }, finishedAt: { $type: 'date' }, result: { $type: 'object' }, error: { $exists: false } },
    { state: { $in: ['failed', 'needs_input', 'cancelled'] }, stage: 'finalize', activeSlot: { $exists: false }, finishedAt: { $type: 'date' }, result: { $exists: false }, error: { $type: 'object' } }
  ] }
]);
const storyboardEvent = define('outbox', obj({
  ...projectOwned, eventId: id, aggregateId: id, eventType: choice('storyboard.requested'),
  payloadIds: obj({ jobId: id, projectId: id }), state: choice('pending', 'sent'), attempts: int(), availableAt: date, sentAt: date
}, ['sentAt']), [], [
  { $expr: { $and: [{ $eq: ['$aggregateId', '$payloadIds.jobId'] }, { $eq: ['$projectId', '$payloadIds.projectId'] }] } },
  { $or: [{ state: 'pending', sentAt: { $exists: false } }, { state: 'sent', sentAt: { $type: 'date' } }] }
]);
export const storyboardDefinitions: CollectionDefinition[] = [
  { ...ideaDefinitions[0], validator: { $or: [ideaDefinitions[0].validator, storyboardJob.validator] }, indexes: [
    ...ideaDefinitions[0].indexes, index('job_project_type', { ownerId: 1, projectId: 1, type: 1, createdAt: -1, _id: -1 })
  ] },
  { ...ideaDefinitions[1], validator: { $or: [ideaDefinitions[1].validator, storyboardEvent.validator] } },
  define('storyboards', obj({
    ...projectOwned, parentId: id, sourceDraftRevision: int(1), content: engineContent, contentHash: hash, storyHash: hash,
    canonicalizationVersion: int(1, 1), state: choice('review_ready', 'approved'),
    estimatedDurationSeconds: { bsonType: ['int', 'double'], minimum: 1, maximum: 90 },
    warnings: list(issue, 30), changeSummary: str(2000), changedSceneIds: list(id, 12),
    plannerConfig: obj({ provider: choice('openrouter', 'fixture'), model: str(100, 1), promptVersion: choice('storyboard-v1'),
      registryVersion: choice('semantic-v1') }),
    createdByJobId: id, approvalId: id
  }, ['parentId', 'changeSummary', 'approvalId']), [
    index('storyboard_history', { ownerId: 1, projectId: 1, createdAt: -1, _id: -1 }),
    index('storyboard_job', { createdByJobId: 1 }, { unique: true })
  ]),
  define('storyboardApplications', obj({
    ...projectOwned, storyboardId: id, revision: int(1), config, contentHash: hash, stale: bool,
    validation: obj({ valid: bool, issues: list(issue, 100) }), draftUpdatedAt: date
  }), [index('storyboard_application_project', { ownerId: 1, projectId: 1 })])
];

// Extend the migration 006 validators without changing its checksum.
const revisionJob = structuredClone(storyboardJob.validator);
const revisionFields = revisionJob.$and[0].$jsonSchema.properties;
revisionFields.type = choice('revision');
revisionFields.inputSnapshot = obj({
  ...storyboardSnapshot.properties, mode: choice('fixture'),
  revision: obj({ source: obj({ kind: choice('storyboard'), id, hash }), instruction: str(4000, 1), sceneId: id }, ['sceneId'])
}, ['permitHash']);
const revisionEvent = structuredClone(storyboardEvent.validator);
revisionEvent.$and[0].$jsonSchema.properties.eventType = choice('revision.requested');
const manualVersion = structuredClone(storyboardDefinitions[2].validator);
const manualFields = manualVersion.$and[0].$jsonSchema;
manualFields.required = manualFields.required.filter((field: string) => field !== 'createdByJobId');
delete manualFields.properties.createdByJobId;
manualFields.properties.state = choice('approved');
manualFields.required.push('approvalId', 'parentId');
export const reviewDefinitions = [
  ...storyboardDefinitions.slice(0, 2).map((definition, index) => ({
    ...definition, previousValidator: definition.validator,
    validator: { $or: [...definition.validator.$or, index === 0 ? revisionJob : revisionEvent] }
  })),
  {
    ...storyboardDefinitions[2], replacedIndex: storyboardDefinitions[2].indexes[1], previousValidator: storyboardDefinitions[2].validator,
    validator: { $or: [storyboardDefinitions[2].validator, manualVersion] },
    indexes: [storyboardDefinitions[2].indexes[0],
      index('storyboard_generation_job', { createdByJobId: 1 }, { unique: true, partialFilterExpression: { createdByJobId: { $exists: true } } })]
  },
  define('approvals', obj({
    ...projectOwned, kind: choice('story'), subjectId: id, subjectHash: hash, reviewedContentHash: hash,
    reviewedDraftRevision: int(1), reviewedDraftHash: hash, approvedBy: id, approvedAt: date,
    reason: choice('explicit', 'visual_inheritance'), inheritedFromApprovalId: id
  }, ['inheritedFromApprovalId']), [
    index('story_review', { ownerId: 1, projectId: 1, reviewedDraftRevision: 1 }, { unique: true })
  ])
];

export const paidStoryboardDefinition = define('storyboardPaidHolds', obj({
  ...base, model: choice('openai/gpt-6.1-terra', 'openai/gpt-6.2-sol'), requestHash: hash,
  estimateMicros: int(1, 100_000), source: choice('dispatch', 'legacy'), attemptId: id, startedAt: date, finishedAt: date,
  observed: obj({ generationId: { ...str(124, 5), pattern: '^gen-[A-Za-z0-9-]+$' }, keyHash: hash,
    costMicros: int(0, 100_000), inputTokens: int(), outputTokens: int() }),
  settledAt: date, actualMicros: int(0, 100_000)
}, ['attemptId', 'startedAt', 'finishedAt', 'observed', 'settledAt', 'actualMicros']), [
  index('paid_attempt_unique', { attemptId: 1 }, { unique: true, partialFilterExpression: { attemptId: { $exists: true } } }),
  index('paid_generation_unique', { 'observed.generationId': 1 }, { unique: true,
    partialFilterExpression: { 'observed.generationId': { $exists: true } } })
], [
  { $or: [{ observed: { $exists: false } }, { attemptId: { $exists: true }, startedAt: { $exists: true }, finishedAt: { $exists: true } }] },
  { $or: [{ settledAt: { $exists: false }, actualMicros: { $exists: false } },
    { settledAt: { $exists: true }, actualMicros: { $exists: true }, observed: { $exists: true },
      $expr: { $and: [{ $eq: ['$actualMicros', '$observed.costMicros'] }, { $lte: ['$actualMicros', '$estimateMicros'] }] } }] }
]);
