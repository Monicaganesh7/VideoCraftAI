# VideoCraft AI — Database Design
**Turn ideas into motion.**

| Document information | Decision |
|---|---|
| Version | 1.0 |
| Date | 20 December 2026 |
| Status | Final V1 design baseline; implementation verification pending |
| Product baseline | VideoCraft_AI_PRD_V1.md |
| Engine baseline | VideoCraft_AI_Pipeline_Technical_Design_V1.md |
| Architecture baseline | VideoCraft_AI_System_Design_V1.md |
| API baseline | VideoCraft_AI_API_Design_V1.md |
| Database | MongoDB Atlas, native Node.js driver, Better Auth MongoDB adapter |
| Media | Private Cloudflare R2; Cloudflare Worker delivery gateway |
| Scope | Approved individual users, V1 capabilities only |
| Status of implementation | Design only; no database provisioned or migration executed |

## 1. Decisions and scope

The PRD defines what the application does; System Design defines how its parts work together; API Design defines how the browser and backend communicate. This Database Design defines what information survives a browser refresh, how it is organized, how records relate, and how the server prevents conflicting changes or duplicate work.

MongoDB is the durable source of truth for business state. R2 holds large binary/derived artifacts. Inngest coordinates execution but is not the only record of jobs. Remotion and the existing TypeScript pipeline produce media. Never store MP4 or MP3 bytes directly in MongoDB.

Use owner-scoped records, immutable versions, approvals, durable jobs, outbox, leases, private assets and frozen publishing revisions. Reuse the existing engine contracts and the approved VideoCraft AI lifecycle.

| V1 feature | Where persisted | Impact |
|---|---|---|
| Four categories | drafts.config and storyboard content | One enum, same planner |
| 30/60/90-second targets | drafts.config, approved snapshot, measured timeline/QA | One enum; actual timing gate |
| Manual scene editing | Mutable draft + immutable storyboard history | Stable scene IDs and CAS revisions |
| Publishing assistant | Bounded postCopy subrecord on video | No separate collection necessary |
| Caption presets | Config and frozen render spec | Local style change, no AI/TTS |
| Visual themes | Config and frozen render spec | Local style change, no AI/TTS |

Gemini remains sole production planner, ElevenLabs the voice provider. No production Groq fallback. No billing, credit ledger, public onboarding, shared teams, advanced editor, vector database, image/video AI provider, recurring schedules or backup product. Free-tier guards use existing operation records and modest internal counters. The prototype is reusable but its automatic quality, both eligible Indian English voices, accepted durations and hosted pipeline remain verification gates.

### 1.1 Persistence decisions

- A conversation counter allocates message sequence; messages are separate documents.
- One logical stage record owns the current execution fence; multiple attempts record execution history.
- Publish intent stores mutable delivery state; immutable publishPayloads records each approved payload revision.
- Resource slots represent actual running compute; rate buckets, service nonces and migrations are bounded operational records, not product features.
- Explicitly retain minimal evidence for unresolved external side effects after user content is deleted.
- Voice samples belong to a service-managed catalog, not another user's project.

These refine System Design section 5. They introduce no separate database service or user-facing features. Start with collections required for the current milestone; create the others when introducing their functionality.

## 2. Persistence conventions

### 2.1 Field types and common records

Notation: `?` means absent when not applicable; `| null` means explicit BSON null. Other fields are required. Opaque application IDs are randomly generated strings (prefixes such as prj_, stb_, vid_, job_, ast_ help debugging but never authorize access). UserID is the stable Better Auth identity. Never mix a string and ObjectId for the same relationship. Hash is SHA-256, 64 lower-case hexadecimal characters. Date is BSON UTC Date, serialized as RFC3339 UTC at API boundary; local scheduled time and timezone are additional fields. Int means bounded BSON Int32; Long means BSON Int64 for counters/bytes/sequence; serialize only safe JS integers to API. Finite numbers prohibit NaN/Infinity. Strings have code-point limits and explicit plain-text semantics.

```typescript
type Base = {
  _id: ID;
  schemaVersion: 1;
  createdAt: Date;
  updatedAt: Date;
};
type Owned = Base & { ownerId: UserID };
type ProjectOwned = Owned & { projectId: ID };
```

Auth-managed fields belong to pinned Better Auth adapter. internalAccess, catalog, migrations and global slots/counters are service-owned; outbox may include owner and project when relevant. Never invent owner for a system maintenance event. API maps _id → id, dates → UTC strings, absent optional projection fields → null where contract requires. Do not expose internal object keys, encryption fields, provider IDs for selectable voices, raw response bodies or fencing tokens.

All owner fields, IDs, state flags, times, hashes and approval actors are generated/derived server-side. Normalize email once with auth-compatible trim/case handling; do not remove dots or plus-tags. User's narration retains exact text and Unicode mapping. Pin record schema version separately from engine plan version and hash canonicalization version.

### 2.2 Validation strategy

| Layer | Responsibility |
|---|---|
| API/Zod | Reject unknown request keys, bounds, expected revision, typed nested structures |
| MongoDB validators | Required fields, BSON types, enums, within-record conditions and limits |
| Unique/partial indexes | Unique approved email, active operation, stage, receipt, destination reservation and payload identity |
| Domain services + transactions | Owner/reference checks, state transitions, immutable fields, atomic multi-record writes |
| Existing engine validators | Safe geometry, exact cue targets/occurrences, semantics, mapping, timing and actual media QA |

Use strict validators (validationAction error) after migration; enumerate allowed properties including _id. Drafts can be incomplete but remain structurally safe; cannot approve invalid draft. MongoDB validators do not enforce foreign keys or compare immutable fields against old values. No ordinary runtime bypass permission; separate migration credentials. Auth schema/indexes owned by supported adapter, not custom password hashing.

Cap app records at initial 256 KiB, job snapshot 128 KiB, receipt 32 KiB. Validate BSON encoded size before writes; large derived alignment/timeline/QA and restricted provider artifacts stored in private R2. If valid storyboard exceeds limit, return actionable size/complexity error and review supported shorter plan, do not truncate meaning. No unbounded chat/version arrays. API input caps remain API Design section 4.1.

### 2.3 Hash boundaries and artifact reuse

Canonical JSON uses pinned serializer (object key order independent, array order significant, stable Unicode and finite number encoding). Hash exact normalized application input, not volatile times, status fields, signed URLs or Mongo natural ordering. Preserve reviewed bytes/artifacts. Version canonicalization and fingerprint rules; recompute migration hashes explicitly.

| Hash / key | Inputs |
|---|---|
| draft contentHash | All InputConfig fields and editablePlan, including ordered scenes |
| storyboard contentHash | Full validated engine plan/application envelope with config, layout, sources, visual instructions |
| storyHash | Ordered narration/pronunciation, semantic visual facts/relationships/cues, category/objective/source context and reviewed voice choice; exclude only proven appearance-only fields |
| speech fingerprint | Same owner/project namespace, exact spoken text/mapping, resolved provider/model/voice/settings and normalization version |
| renderSpecHash | Exact approved storyboard/approval, timeline/caption and referenced asset hashes, visual overrides, theme/preset, pinned compiler/registry/font/build |
| outputHash | SHA-256 of actual encoded MP4 bytes |
| story approval subjectHash | storyHash; bind full reviewed contentHash/config additionally |
| preview approval subjectHash | renderSpecHash |
| final approval subjectHash | Canonical {renderSpecHash,outputHash} |
| post-copy contextHash | Approved final asset/spec, approved content and bounded user request/prompt version |
| contentKey (publishing) | video ID, output hash, provider destination account and exact outgoing caption; deliberately excludes time and credential/epoch changes to catch accidental duplicate publication |
| payloadHash | Full immutable publication payload including approval, connection/epoch, mode and schedule |
| requestHash | Validated method/path/body, preconditions, version; excludes trace IDs |

The publishing contentKey is an internal dedupe refinement: changing time, reconnecting the same destination or submitting with another key must not create a second unresolved post of identical content. payloadHash still includes destination epoch and UTC/timezone/offset. Explicit repost confirmation after a known successful post is a distinct intent. No cross-user or cross-project private artifact sharing. Cache reuse requires matching fingerprint and verified artifact hash; AI regeneration is not assumed deterministic.

## 3. Relationships

```mermaid
erDiagram
    USER ||--o| PREFERENCES : owns
    USER ||--o{ PROJECT : owns
    USER ||--o| INSTAGRAM_CONNECTION : connects
    PROJECT ||--|| DRAFT : edits
    PROJECT ||--|| CONVERSATION : contains
    CONVERSATION ||--o{ MESSAGE : orders
    PROJECT ||--o{ STORYBOARD : versions
    STORYBOARD ||--o{ VIDEO : prepares
    STORYBOARD ||--o{ APPROVAL : story_approval
    VIDEO ||--o{ APPROVAL : preview_final_approval
    PROJECT ||--o{ JOB : processes
    JOB ||--o{ JOB_STAGE : checkpoints
    JOB_STAGE ||--o{ STAGE_ATTEMPT : attempts
    JOB ||--o{ RENDER_ATTEMPT : renders
    PROJECT ||--o{ ASSET : stores
    VIDEO }o--o{ ASSET : references
    PROJECT ||--o{ PUBLISH_INTENT : schedules
    PUBLISH_INTENT ||--o{ PUBLISH_PAYLOAD : revisions
    PUBLISH_INTENT ||--o{ PUBLISH_ATTEMPT : delivers
    PUBLISH_PAYLOAD }o--|| VIDEO : pins
    PUBLISH_PAYLOAD }o--|| INSTAGRAM_CONNECTION : targets
    ASSET ||--o{ MEDIA_GRANT : authorizes
```

This is a logical ER diagram, not MongoDB joins enforced by the database. Parent IDs plus owner IDs are validated on every nested access. One personal workspace is represented by authenticated user ID; no workspaces collection. An asset can originate from one version and be reused by another within the same project. Publication pins both connection and provider account identity/epoch, not mutable selectedVideoId.

### 3.1 MongoDB versus R2

| MongoDB | R2 |
|---|---|
| User/session/preference and approved email relationship | Authorized voice samples |
| Topic, notes/script, chat, editable plan, approved snapshots | Per-scene audio and raw/normalized alignment |
| Versions and approvals, selected pointers | Compiled timeline and caption JSON |
| Job-stage state, hashes, attempt records, progress | MP4, thumbnails and detailed QA artifacts |
| Connection credentials encrypted, post copy, scheduled payload and outcome metadata | Restricted large provider response artifacts if necessary |

Example: MongoDB video record stores outputAssetId, its hash, duration and validation summary. assets stores the private object key. Gateway looks up authorization and streams bytes directly from R2. Neither a guessed ID nor object path permits playback.

## 4. Shared nested schemas

### 4.1 InputConfig and existing plan contract

```typescript
type InputConfig = {
  topic: string; notes: string; script: string; audience: string;
  category: 'educational'|'interesting_facts'|'motivational'|'storytelling';
  targetSeconds: 30|60|90;
  voicePreset: string; // approved catalog ID only
  theme: 'clean_light'|'dark'|'vibrant';
  captionPreset: 'minimal'|'bold'|'highlighted';
}
```

Topic <=2,000 code points, combined notes/script <=20,000, audience <=200; title 1–100. Empty draft strings allowed. Meaningful topic or script required for generation. Catalog voice availability may be false; a new draft can save a preference but production cannot start until resolved.

Store the exact versioned StoryboardPlan expected by API section 4.1, including input config, title/objective, sources, ordered scenes and warnings. Persist trusted application identity outside AI-controlled fields; when embedding engine identity fields, derive from owner/project/version and validate matches. Stable scene IDs, narration blocks, pronunciation mappings, estimated duration, component mode or bounded vector mode, semantic motion cues with exact phrase occurrence and source references. Existing engine Zod registry is authoritative: inspect repository before implementing exact discriminated unions; do not introduce a parallel storyboard schema. Versioned application envelope may wrap legacy plan without regenerating. Map API category/theme spellings to validated engine values (e.g. interesting_facts vs interesting-facts, clean_light vs clean) through one tested adapter; no duplicate concepts in storage.

Reuse AnimatedTitle/Hook, LabeledDiagram, ProcessFlow, Comparison, Timeline, Chart/Counter, StepSequence, Summary/Takeaway and existing semantic artwork and motion presets. Custom vector geometry uses bounded shape/path/transform/group/cue data. Initial limits: up to 12 scenes, 60 vector objects and 120 events per scene, path length 4,000 and group depth 4; stricter existing registry limits apply. No executable code or arbitrary URLs/SVG markup. Validate semantic references (e.g. arrows and sound waves must be correct), not only shape schema; review actual motion and quality. Approved facts/narration are never silently normalized into another meaning.

### 4.2 Common objects

- FieldIssue: {path:string<=300,code:string<=80,message:string<=500}. Cap 100 issues per record; summary if more.
- SafeError: {code:string<=80,message:string<=500,retryable:boolean,correlationId:ID}; no raw payload or credentials.
- Lease: {holder:ID,until:Date,fence:Long}; increasing fence; expiration prompts inspection rather than assumption of remote failure.
- VoiceConfig: {preset,provider:"elevenlabs",model,voiceId,accent,label,settings,normalizationVersion,testOnly}; settings closed schema from actual adapter and fingerprint; no browser-provided provider voice/config, do not assume accent/rights.
- EncryptedSecret: {algorithm:"A256GCM",keyVersion,nonce:BinData,ciphertext:BinData,tag:BinData}; authenticated associated owner/connection/purpose, unique nonce; master key outside database.
- CaptionOverride: {sceneId,speechFingerprint,sourceStart:Int,sourceEnd:Int,displayText:string<=200}; half-open Unicode code-point span in original narration; no overlap/meaning change; max 100 overrides; invalidate affected mappings when speech changes.
- SpeechBinding: {sceneId,fingerprint,audioAssetId,alignmentAssetId,actualDurationSeconds,spokenInputHash,normalizationVersion}; exact text/mapping stored in approved content or restricted alignment artifact.
- RenderSpec: {schemaVersion,storyboardId,storyApprovalId,storyHash,contentHash,voiceConfig,speechBindings,timelineAssetId,timelineHash,captionAssetId,captionHash,captionOverrides,theme,captionPreset,width:1080,height:1920,fps:30,totalFrames,compilerVersion,registryVersion,fontVersion,rendererBuildId,assets:[{assetId,sha256,kind}]}. Include validated visual data by pinned storyboard/overrides (if supported by engine); no URL/token. Build this only after measured timing is known. Pin typed composition ID/version; exact timeline semantics from engine.
- QA: {passed:boolean,checks:{dimensions,frameRate,frameCount,duration,videoCodec,audioCodec,audioNonempty,decode,integrity,captionBounds,layout},durationSeconds,frameCount,checkedAt:Date,validatorVersion,detailAssetId?}. Every required check true for Ready. Subjective human review separate.
- PostCopy: {revision:Int,contextHash,title,caption,hashtags,cta,updatedAt}; title<=100, caption<=2200, <=30 tags each<=100, CTA<=300; outgoing combined caption validated against current provider requirements, no silent truncation.

Render spec and hash absent while video preparing. Commit once on preview-ready, then immutable. Voice and approved input already frozen in the preparation job. Final render reads same spec, not latest draft or currently deployed component build.

## 5. Collection schemas

Every collection inherits the indicated base. Field lists below define logical persisted shape, not automatically deployed validators. Optional fields absent unless null explicitly specified. References use exact same owner/project except service-owned catalog and connection. Enum spelling follows API. Full nested registry union must be generated/reused from actual engine at implementation.

### 5.1 Identity and preferences

| Collection / base | Fields and constraints |
|---|---|
| Auth-managed | Better Auth users, sessions, accounts, verification via pinned supported adapter; no app-defined password/auth schema |
| internalAccess / Base | normalizedEmail:string<=254, enabled:boolean, provisionedUserId?:UserID, provisioningState:pending/active/disabled, operatorRef?:string, invitationHash?:Hash, invitationExpiresAt?:Date, invitationConsumedAt?:Date, registrationClaim?:Lease |
| preferences / Owned | revision:Int>=1, timezone:IANA string<=100, defaultVoicePreset:catalog ID |

Profile name/email live in Better Auth; timezone and default voice live in preferences. A06 accepts either a name-only change or a timezone/default-voice change, not both in one request. Name-only uses the supported auth user service; preference changes use expectedRevision CAS and increment revision. The UI submits independent updates and reports each result; no distributed transaction or repair workflow for profile edits. The preference revision guards preference fields, not the auth name.

A01 requires an enabled approved email and a single-use invitation delivered by the operator after out-of-band email verification. Store only the hash of a cryptographically random secret, bound to normalizedEmail, with expiry and consumption timestamp. Check expiry synchronously; never TTL-delete the allowlist record. Claim registration conditionally on enabled, unconsumed, unexpired invitation and current claim fence. Use supported Better Auth signup with native-route bypass blocked. If the adapter supports a shared transaction, consume invitation and activate linked user atomically; otherwise keep account inaccessible until a conditional activation write links the exact auth user and consumes the invitation together. Recover partial creation through operator-assisted reconciliation of the exact account; never attach an unrelated existing account or automatically release an uncertain claim. Definitive failure may release the claim without consuming the invitation. No session is returned before activation; generic 403 on denied registration, no public pending state. Never log secrets. Rate-limit registration as in API section 3. Disable access blocks new work, cancels queued generation, pauses unclaimed publishing and reconciles submitted actions; sign-out alone leaves accepted jobs active.

### 5.2 Project, draft and conversation

| Collection / base | Fields and constraints |
|---|---|
| projects / Owned | title:string1..100, revision:Int>=1, draftRevision:Int>=1, contentRevision:Long>=1, conversationId:ID, currentStoryboardId?:ID, latestReadyVideoId?:ID, selectedVideoId?:ID, activeJobId?:ID, deletedAt:Date or null, flags:{drafts,generating,ready,scheduled,published,needsAttention:boolean} |
| drafts / ProjectOwned | revision:Int>=1, config:InputConfig, editablePlan:StoryboardPlan or null, sourceStoryboardId?:ID, stale:boolean, contentHash:Hash, canonicalizationVersion:1, validation:{valid:boolean,issues:FieldIssue[]} |
| conversations / ProjectOwned | kind:project, nextSequence:Long>=1 |
| messages / ProjectOwned | conversationId:ID, sequence:Long>=1, role:user/assistant, text:string<=12000, sourceStoryboardId?:ID, sourceVideoId?:ID, jobId?:ID, messageKey?:string<=100 |

One draft and conversation per project. Project metadata revision controls rename/selection; draft revision controls autosave; parent contentRevision fences deletion and child commits. draftRevision mirror updated in same transaction. If topic/config and embedded plan disagree, mark stale and require explicit validated replan/diff before preparation. Project flags are repairable projections of actual records, not authorization or workflow state. Selection never approves. Candidate arriving after newer draft persists as history; only explicit apply/restore with current revision changes draft. Stable message sequence allocated transactionally; dedupe by jobId/messageKey. Retain bounded recent messages/summary context in planning snapshot, not an unbounded embedded chat array.

### 5.3 Immutable storyboards, approvals and video versions

| Collection / base | Fields and constraints |
|---|---|
| storyboards / ProjectOwned | parentId?:ID, sourceDraftRevision:Int, content:StoryboardPlan, contentHash:Hash, storyHash:Hash, canonicalizationVersion:1, state:review_ready/approved, estimatedDurationSeconds:finite positive number, warnings:FieldIssue[], changeSummary?:string<=2000, changedSceneIds:ID[0..12], plannerConfig:{provider:"gemini",model,promptVersion}, createdByJobId?:ID, approvalId?:ID |
| approvals / ProjectOwned | kind:story/preview/final, subjectId:ID, subjectHash:Hash, approvedBy:UserID, approvedAt:Date, reviewedContentHash?:Hash, renderSpecHash?:Hash, outputHash?:Hash, inheritedFromApprovalId?:ID, reason:explicit/visual_inheritance/voice_change_confirmation |
| videos / ProjectOwned | storyboardId:ID, storyApprovalId:ID, parentVideoId?:ID, state:preparing/preview_ready/rendering/validating/ready_for_review/approved/failed/cancelled, resolvedVoice:VoiceConfig, theme:Theme, captionPreset:CaptionPreset, renderSpec?:RenderSpec, renderSpecHash?:Hash, durationSeconds?:number, timelineAssetId?:ID, outputAssetId?:ID, outputHash?:Hash, qa?:QA, previewApprovalId?:ID, finalApprovalId?:ID, postCopy?:PostCopy, failedFrom?:preparing/rendering/validating |

Storyboards' content/hashes immutable on creation, only lifecycle/approval reference advances. G01 freezes the saved plan as a new approved snapshot if needed and records exact story approval. Inheritance only for proven unchanged semantics, with new reviewed contentHash and explicit lineage; final approval never inherited. Preview approval references exact video/spec; final references exact video/spec/MP4. postCopy is the only bounded editable content subrecord on an approved video and is explicitly excluded from media hashes. Its revision independent. Prior approved output remains unchanged by newer draft, preview or post-copy edit. Preserve history while dependent jobs/schedules need it.

### 5.4 Jobs, stages, attempts and render slots

| Collection / base | Fields and constraints |
|---|---|
| jobs / ProjectOwned | type:brainstorm/storyboard/revision/prepare_preview/final_render/post_copy/cleanup, state:queued/running/cancel_requested/cancelled/succeeded/needs_input/failed, revision:Int>=1, stage:queued/planning/visuals/speech/compile/render/validate/finalize/cleanup, activeSlot?:true, inputSnapshot:typed union (section 5.5), inputHash:Hash, executionAttempt:Int>=1, deadlineAt:Date, cancellationRequestedAt?:Date, progress:{completedScenes?:Int,totalScenes?:Int,renderPercent?:number0..100}, result?:JobResult, error?:SafeError, inputRequest?:InputRequest, finishedAt?:Date |
| jobStages / ProjectOwned | jobId:ID, stageKey:string<=100, state:pending/leased/request_started/outcome_unknown/succeeded/failed/cancelled, fingerprint:Hash, currentAttemptId?:ID, fence:Long>=0, lease?:Lease, artifactIds:ID[0..30], error?:SafeError |
| stageAttempts / ProjectOwned | jobId:ID, stageId:ID, attemptNumber:Int>=1, fence:Long>=1, fingerprint:Hash, state:started/request_started/succeeded/failed/outcome_unknown/cancelled, providerRequestId?:string<=200, outputKeys:string[0..30], artifactIds:ID[0..30], usage?:{inputTokens?,outputTokens?,totalTokens?,speechCharacters?,chargedCredits?}, startedAt:Date, finishedAt?:Date, error?:SafeError |
| renderAttempts / ProjectOwned | jobId:ID, videoId:ID, stageId:ID, fence:Long>=1, attemptNumber:Int>=1, sandboxId?:string, commandId?:string, state:allocating/running/uploading/validating/succeeded/failed/stopping/stopped/outcome_unknown, rendererBuildId:string, deadlineAt:Date, resultManifestKey:string, slotId:ID, lastObservedAt?:Date, error?:SafeError |

Record genuine measured usage if available, unknown otherwise; not a credits ledger. JobResult and InputRequest exactly API section 4.2; assistant suggestions bounded 3–5, candidate ID, preview/video ID, postCopy revision or cleanup externalOutcomePending. Render percent null outside measured render. Appearance G07 uses prepare_preview job with appearance-only snapshot and verified cached speech; never schedules voice/model. Cleanup type exempt from activeSlot; may run after tombstone.

Active content jobs queued/running/cancel_requested hold activeSlot:true; terminal states unset. Keep one current logical stage per job/stageKey; stage attempt history cannot replace stage fence. Deterministic keys plan, speech:<sceneId>, compile, render, validate, finalize, post_copy, cleanup. Reuse compatible checkpoints on same-job retry only; validate fingerprints. Explicit retry increments executionAttempt and revision. Provider request_started persisted before network effects; ambiguity blocks repeat until allowed as API specifies.

### 5.5 Job input snapshots (bounded discriminated union)

| Type | Frozen input |
|---|---|
| brainstorm | sourceDraftRevision, config, prompt, conversationId, bounded context summary/messages |
| storyboard | sourceDraftRevision, config, bounded conversation, planner model/prompt/registry versions |
| revision | sourceDraftRevision, source kind/id/hash, instruction, optional sceneId, relevant source snapshot/refs, planner config |
| prepare_preview (story) | storyboardId/storyApprovalId, contentHash/storyHash, videoId, exact voice config, target, compiler/registry/font/build |
| prepare_preview (appearance) | sourceVideoId/renderSpecHash, new videoId, verified same story approval, theme/caption/overrides, compatible asset references, pinned versions |
| final_render | videoId, previewApprovalId, renderSpecHash, timeline and input asset references/hashes, build |
| post_copy | videoId/finalApprovalId/outputHash, approved context hash, instruction, planner config, expected postCopy revision if exists |
| cleanup | tombstoned project ID, cleanup checkpoint and minimal dependencies |

No job reads latest mutable draft for execution. IDs/hashes are server derived. Pin candidate output creation once, guard write of post copy by expected revision so a slow AI result cannot overwrite newer manual edits. If CAS fails, finish needs_input with safe conflict; preserve newer copy and the generated suggestion in bounded private result artifact if needed. API response never exposes raw provider response.

### 5.6 Assets, samples and access grants

| Collection / base | Fields and constraints |
|---|---|
| assets / ProjectOwned | kind:audio/alignment/timeline/captions/thumbnail/preview/video/qa/provider_response, originVideoId?:ID, originJobId:ID, originAttemptId?:ID, objectKey:string<=1024, state:staging/ready/deleting/deleted, sha256?:Hash, bytes?:Long>0, contentType:allowlist, producerFingerprint:Hash, metadata:{durationSeconds?,width?,height?,fps?,codec?,frameCount?,schemaVersion?}, readyAt?:Date |
| voiceSamples / Base | preset:catalog ID, voiceConfigurationHash:Hash, label,accent,objectKey,sha256,bytes,contentType,enabled:boolean, rightsConfigurationVersion:string |
| mediaGrants / Owned | projectId?:ID, assetId:ID, tokenHash:Hash, purpose:preview/download/ingest/voice_sample, intentId?:ID, payloadId?:ID, expiresAt:Date, revokedAt?:Date |

Ready requires verified bytes/hash/type and matching metadata, never mere file existence. Provider response kind restricted debugging only, not general media grant. Voice sample uses same endpoint V05 preview purpose but internal purpose voice_sample and service catalog ID; require enabled and rights-approved, no projectId. Other grants require same-owner live project asset. Meta ingress binds exact intent and payload; only allowed frozen asset. Scoped render transfers use attempt-specific short-lived presigned URLs, not browser grants or stored reusable bearer URLs; render attempt stores intended exact keys/methods and deadline. R2 key immutable:
```text
owners/{ownerId}/projects/{projectId}/versions/{versionId}/attempts/{attemptId}/{assetId}.{ext}
```
For pre-version work, use server-generated operation version segment, never client path. Verify SHA-256 independently of ETag. Generate grants on demand, store only token hash and expiry. R2 authorization not inferred from bucket/path.

### 5.7 Operational collections

| Collection / base | Fields and constraints |
|---|---|
| commands / Owned | projectId?:ID, scope:string<=300, idempotencyKey:string16..128, requestHash:Hash, state:accepted, responseStatus:Int, responseBody:bounded JSON<=32KiB, resourceIds:ID[0..10] |
| outbox / Base | ownerId?:UserID, projectId?:ID, eventId:ID, aggregateId:ID, eventType:allowlist, payloadIds:closed ID references, state:pending/leased/sent/dead, attempts:Int>=0, availableAt:Date, lease?:Lease, sentAt?:Date, lastError?:SafeError |
| resourceSlots / Base | resource:render_global/speech_global/owner_stage, slotNumber:Int, ownerId?:UserID, attemptId?:ID, state:free/reserved/active/reclaiming, fence:Long>=0, lease?:Lease, deadlineAt?:Date, providerResourceId?:string |
| rateLimitBuckets / Base | subjectHash:Hash, action:string<=80, windowStart:Date, count:Int>=0, expiresAt:Date |
| serviceNonces / Base | serviceId:string<=80, nonceHash:Hash, expiresAt:Date |
| schemaMigrations / Base | migrationName:string, checksum:Hash, state:running/completed/failed, checkpoint?:bounded JSON, lease?:Lease, errorCode?:string |

Commands persist accepted result atomically with job/outbox; avoid half-accepted receipts. K endpoints from API require idempotency key and hash; reject same key/different body, replay exact original result after authorization. No bearer URL or token in receipt. OAuth connect and access grant responses not replayed. Outbox IDs only; duplicate dispatch is safe only because domain checks claims. Initial global render slot 1, speech 2, owner stage slots 2; render reservation retained until remote compute confirmed stopped or hard lifetime expired. Count budget from existing records and conservative service limits; no paid upgrade, separate wallet or reservation ledger.

### 5.8 Instagram and publishing

| Collection / base | Fields and constraints |
|---|---|
| instagramConnections / Owned | revision:Int>=1, state:connected/expiring/reconnect_required/disconnected, instagramUserId?:string<=100, username?:string<=100, accountType?:BUSINESS/CREATOR, scopes:string[0..20], encryptedToken?:EncryptedSecret, expiresAt?:Date, tokenRevision:Int>=1, destinationEpoch:Int>=1, refreshLease?:Lease, reconciliationOnly:boolean |
| oauthStates / Owned | stateHash:Hash, initiatingSessionHash:Hash, returnProjectId?:ID, state:pending/exchanging/consumed/failed, expiresAt:Date, consumedAt?:Date |
| publishIntents / ProjectOwned | revision:Int>=1, payloadId:ID, payloadRevision:Int>=1, videoId:ID, instagramUserId:string, contentKey:Hash, state:PublishState, unresolved:boolean, dueAt:Date, retryDeadlineAt:Date, claim?:Lease, claimFence:Long>=0, submissionBarrier:boolean, nextCheckAt?:Date, publishedAt?:Date, providerMediaId?:string, permalink?:string, error?:SafeError |
| publishPayloads / ProjectOwned | intentId:ID, revision:Int>=1, videoId:ID, videoApprovalId:ID, assetId:ID, outputHash:Hash, connectionId:ID, instagramUserId:string, usernameAtApproval:string, destinationEpoch:Int, caption:string<=configured limit, mode:now/schedule, schedule?:{scheduledAtUtc:Date,localTime:string,timezone:string,utcOffset:string}, approvedBy:UserID, approvedAt:Date, payloadHash:Hash, contentKey:Hash, supersedesPayloadId?:ID, repostOfIntentId?:ID |
| publishAttempts / ProjectOwned | intentId:ID, payloadId:ID, attemptNumber:Int>=1, fence:Long>=1, phase:container/processing/publish/reconcile, submissionState:not_started/request_started/confirmed/failed_safe/outcome_unknown, containerId?:string, requestStartedAt?:Date, providerMediaId?:string, permalink?:string, nextCheckAt?:Date, error?:SafeError |

PublishState exactly API U01–U06: scheduled/queued/claimed/preparing/processing/submitting/published/paused_auth/failed_safe/outcome_unknown/needs_attention/cancelled. dueAt UTC from schedule or accepted-at now; retryDeadlineAt dueAt+15 minutes. Server enforces explicit IANA timezone/local offset, 5-minute minimum and 7-day maximum; no silent DST adjustment. All unterminal states unresolved:true, only published/cancelled false. Unknown holds barrier and evidence. Schedule edit/new caption is new immutable payload, CAS intent pointer; keep old payload as review history. Normal video selection/edit never mutates intent. Post copy is not outgoing timed caption.

One connection per owner; reserve provider ID while active OR reconciliation-only (unset on fully disconnected resolved record). Same-account reconnect may refresh token; never rewrite pinned destination/payload. Different destination increments epoch and is blocked if submitted old outcome unresolved. Disconnect pauses unclaimed work and retains minimal encrypted credential only for reconciliation when necessary. No password collection or token return to client.

## 6. Concrete document examples

Illustrative readable JSON (BSON Dates stored as Date, not strings). Placeholder hashes/IDs not actual computation or existing records. Examples show complete project/draft shape and how versions/publishing refer to each other.

```json
{
  "_id": "prj_solar", "schemaVersion": 1, "ownerId": "user_example",
  "title": "How solar panels work", "revision": 1, "draftRevision": 1,
  "contentRevision": 1, "conversationId": "cnv_solar",
  "deletedAt": null, "flags": {
    "drafts": true, "generating": false, "ready": false,
    "scheduled": false, "published": false, "needsAttention": false
  },
  "createdAt": "2026-12-20T10:00:00.000Z", "updatedAt": "2026-12-20T10:00:00.000Z"
}
```

```json
{
  "_id": "dft_solar", "schemaVersion": 1, "ownerId": "user_example",
  "projectId": "prj_solar", "revision": 1,
  "config": {
    "topic": "How solar panels work", "notes": "", "script": "",
    "audience": "General beginners", "category": "educational",
    "targetSeconds": 30, "voicePreset": "indian-english-female",
    "theme": "clean_light", "captionPreset": "highlighted"
  },
  "editablePlan": null, "stale": true,
  "contentHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "canonicalizationVersion": 1, "validation": {"valid": false, "issues": []},
  "createdAt": "2026-12-20T10:00:00.000Z", "updatedAt": "2026-12-20T10:00:00.000Z"
}
```

Later, a valid storyboard is approved; G01 persists vid_solar in preparing state (no renderSpec/hash yet), with storyApprovalId and resolved voice. Once speech/timing meets the 27–30 second band and QA passes, freeze renderSpec/timeline/hash and mark preview_ready. G03 inserts preview approval, final render job and eventually encoded asset; V04 inserts final approval.

Example frozen payload after a hypothetical successful video, with correct timezone conversion:

```json
{
  "_id": "pay_solar", "schemaVersion": 1, "ownerId": "user_example",
  "projectId": "prj_solar", "intentId": "pub_solar", "revision": 1,
  "videoId": "vid_solar", "videoApprovalId": "apr_final_solar", "assetId": "ast_solar",
  "outputHash": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "connectionId": "igc_example", "instagramUserId": "17841400000000000",
  "usernameAtApproval": "example_creator", "destinationEpoch": 1,
  "caption": "Solar energy explained. #SolarEnergy", "mode": "schedule",
  "schedule": {"scheduledAtUtc": "2026-12-22T12:30:00.000Z",
    "localTime": "2026-12-22T18:00", "timezone": "Asia/Kolkata", "utcOffset": "+05:30"},
  "approvedBy": "user_example", "approvedAt": "2026-12-20T10:20:00.000Z",
  "contentKey": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "payloadHash": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
  "createdAt": "2026-12-20T10:20:00.000Z", "updatedAt": "2026-12-20T10:20:00.000Z"
}
```

```json
{
  "_id": "pub_solar", "schemaVersion": 1, "ownerId": "user_example",
  "projectId": "prj_solar", "revision": 1, "payloadId": "pay_solar", "payloadRevision": 1,
  "videoId": "vid_solar", "instagramUserId": "17841400000000000",
  "contentKey": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "state": "scheduled", "unresolved": true, "claimFence": 0, "submissionBarrier": false,
  "dueAt": "2026-12-22T12:30:00.000Z", "retryDeadlineAt": "2026-12-22T12:45:00.000Z",
  "createdAt": "2026-12-20T10:20:00.000Z", "updatedAt": "2026-12-20T10:20:00.000Z"
}
```

## 7. Index catalog

All collections have built-in unique _id. Create correctness and required access-path indexes with their milestone; optional dashboard filter indexes are deferred until measured need. Additional indexes below use explicit key order. U = unique; P = partial filter; TTL 0 = expireAfterSeconds:0. Actual server compatibility and query plans verified before release. Do not apply blanket uniqueness to nullable fields. All project-based queries include ownerId and live-parent checks.

| Collection / index | Keys in order | Options |
|---|---|---|
| internalAccess / access_email | normalizedEmail:1 | U |
| internalAccess / invitation_hash | invitationHash:1 | U, P {invitationHash:{$type:"string"}} |
| internalAccess / access_user | provisionedUserId:1 | U, P {provisionedUserId:{$type:"string"}} |
| preferences / preference_owner | ownerId:1 | U |
| projects / project_list | ownerId:1,deletedAt:1,updatedAt:-1,_id:-1 | Cursor |
| projects / project_flag_FIELD | ownerId:1,deletedAt:1,flags.FIELD:1,updatedAt:-1,_id:-1 | Add per measured filter need (six flags) |
| drafts / draft_owner_project | ownerId:1,projectId:1 | U |
| conversations / conversation_project | ownerId:1,projectId:1,kind:1 | U |
| messages / message_order | ownerId:1,projectId:1,conversationId:1,sequence:1 | U |
| messages / message_once | jobId:1,messageKey:1 | U, P {jobId:{$type:"string"},messageKey:{$type:"string"}} |
| storyboards / storyboard_history | ownerId:1,projectId:1,createdAt:-1,_id:-1 | History |
| approvals / approval_subject | ownerId:1,kind:1,subjectId:1,subjectHash:1 | U |
| videos / video_history | ownerId:1,projectId:1,createdAt:-1,_id:-1 | History |
| jobs / active_project_job | ownerId:1,projectId:1 | U, P {activeSlot:true} |
| jobs / job_deadline | state:1,deadlineAt:1,_id:1 | Recovery |
| jobs / job_project | ownerId:1,projectId:1,createdAt:-1,_id:-1 | History/cleanup |
| jobStages / stage_logical | jobId:1,stageKey:1 | U |
| jobStages / stage_recovery | state:1,lease.until:1 | Recovery |
| stageAttempts / attempt_sequence | stageId:1,attemptNumber:1 | U |
| renderAttempts / render_sequence | jobId:1,attemptNumber:1 | U |
| renderAttempts / render_deadline | state:1,deadlineAt:1 | Reconcile |
| assets / asset_key | objectKey:1 | U |
| assets / asset_reuse | ownerId:1,projectId:1,kind:1,producerFingerprint:1,state:1 | Ready-only query; verify hashes |
| assets / asset_cleanup | ownerId:1,projectId:1,state:1,_id:1 | Cleanup |
| voiceSamples / sample_preset | preset:1,voiceConfigurationHash:1 | U |
| commands / command_key | ownerId:1,scope:1,idempotencyKey:1 | U |
| commands / command_cleanup | ownerId:1,projectId:1,_id:1 | Cleanup |
| outbox / outbox_event | eventId:1 | U |
| outbox / outbox_due | state:1,availableAt:1,_id:1 | Dispatch |
| outbox / outbox_lease | state:1,lease.until:1 | Recovery |
| resourceSlots / slot_global | resource:1,slotNumber:1 | U, P {resource:{$in:["render_global","speech_global"]}} |
| resourceSlots / slot_owner | resource:1,ownerId:1,slotNumber:1 | U, P {resource:"owner_stage"} |
| resourceSlots / render_owner | ownerId:1 | U, P {resource:"render_global",ownerId:{$type:"string"}} |
| rateLimitBuckets / rate_bucket | subjectHash:1,action:1,windowStart:1 | U |
| rateLimitBuckets / rate_expiry | expiresAt:1 | TTL 0 |
| serviceNonces / nonce_once | serviceId:1,nonceHash:1 | U |
| serviceNonces / nonce_expiry | expiresAt:1 | TTL 0 |
| schemaMigrations / migration_name | migrationName:1 | U |
| instagramConnections / connection_owner | ownerId:1 | U |
| instagramConnections / connection_account | instagramUserId:1 | U, P {instagramUserId:{$type:"string"}} |
| instagramConnections / connection_refresh | state:1,expiresAt:1 | Refresh |
| oauthStates / oauth_state | stateHash:1 | U |
| oauthStates / oauth_expiry | expiresAt:1 | TTL 0 |
| publishIntents / intent_due | state:1,dueAt:1,_id:1 | Scheduler |
| publishIntents / intent_history | ownerId:1,projectId:1,createdAt:-1,_id:-1 | History |
| publishIntents / intent_unresolved | ownerId:1,contentKey:1 | U, P {unresolved:true} |
| publishIntents / intent_reconcile | state:1,nextCheckAt:1 | Unknown/stalled |
| publishIntents / intent_account | ownerId:1,instagramUserId:1,unresolved:1 | Connection checks |
| publishPayloads / payload_revision | intentId:1,revision:1 | U |
| publishPayloads / payload_repost_lookup | ownerId:1,contentKey:1,createdAt:-1 | Confirmed publication lookup |
| publishAttempts / publish_attempt_number | intentId:1,attemptNumber:1 | U |
| publishAttempts / publish_attempt_due | submissionState:1,nextCheckAt:1 | Reconciliation |
| mediaGrants / grant_token | tokenHash:1 | U |
| mediaGrants / grant_expiry | expiresAt:1 | TTL 0 |
| mediaGrants / grant_revoke | ownerId:1,projectId:1,revokedAt:1 | Revocation |

For project-owned collections lacking owner/project index (approvals, jobStages, stageAttempts, renderAttempts, publishPayloads, publishAttempts) add (ownerId:1,projectId:1,_id:1) for bounded cleanup. Partial predicates must match actual query; validate named indexes/options by migration rather than relying on createIndex for upgrades. Global free render slot unsets ownerId; retain until compute stops. Provider account reservation unsets ID only when disconnected and fully reconciled. TTL is housekeeping, not authorization; every request checks expiry synchronously. No TTL on accepted approvals, schedules, command records or unresolved provider evidence.

## 8. State transitions and invariants

### 8.1 Content, previews and output

```mermaid
stateDiagram-v2
    [*] --> preparing
    preparing --> preview_ready
    preparing --> failed
    preparing --> cancelled
    preview_ready --> rendering
    rendering --> validating
    rendering --> failed
    rendering --> cancelled
    validating --> ready_for_review
    validating --> failed
    validating --> cancelled
    ready_for_review --> approved
```

| Transition | Guard and writes |
|---|---|
| Draft revision N → N+1 | Owner, live parent, expected revision; rehash, validate safe drafts, update parent mirror |
| Storyboard review_ready → approved | Reviewed full hash and story hash, explicit approval or validated appearance inheritance |
| Preparing → preview_ready | Valid story approval, eligible resolved voice, all verified scene audio/alignment, measured duration band, valid timeline/captions and pinned render spec; finish prep job/release slot |
| Preview_ready → rendering | Exact spec, explicit preview approval; create separate final_render job and claim slot |
| Rendering → validating | Current attempt fence, result manifest/encoded artifact staged |
| Validating → ready_for_review | Verified output hash, full QA, current attempt, no cancel/delete, publish ready asset and latestReady pointer atomically |
| Ready_for_review → approved | Explicit final review; exact spec+output hash; insert final approval |
| Active build → failed/cancelled | Conditional current job transition; preserve unrelated prior ready/export and schedule |

Preview remains interactive, not MP4. 30 target = 810–900 frames, 60 = 1620–1800, 90 = 2430–2700; measured audio/holds and hard max 90. Out-of-band returns needs_input, no production-ready output. Duration/probe profile and caption mapping checked in application. Failed render retry on unchanged spec returns to rendering by explicit same-job retry; failed preparation can return to preparing if input unchanged and safely retryable. No reopening ready/approved encoded output. Appearance revision creates new video/spec with verified reuse; no automatic final render.

### 8.2 Jobs and stages

Jobs queued/running/cancel_requested hold activeSlot and parent pointer except cleanup. Terminal needs_input/failed/succeeded/cancelled release slot and record finishedAt. Failed or retryable needs_input may queue same job on unchanged input via explicit retry; correction requiring new approval is new job. Cancel queued immediately; running cancel_requested prevents future effects and Ready commit. No cancelled job automatically retried.

Stage pending → leased → request_started → succeeded/failed/outcome_unknown; pure compile/validate can succeed directly from leased. On takeover increase current stage fence and allocate new attempt only when safe. Expired request_started goes to reconciliation, not automatic charge repeat. Saved artifact with verified expected hash can restore succeeded; otherwise explicit allowed retry acknowledges possible repeat and budget. Attempts immutable except their lifecycle/results. Render slot remains occupied during uncertain remote compute. Fencing counter never resets on release.

### 8.3 Publishing state transitions

```mermaid
stateDiagram-v2
    [*] --> scheduled
    [*] --> queued
    scheduled --> claimed
    queued --> claimed
    claimed --> preparing
    preparing --> processing
    processing --> submitting
    submitting --> published
    submitting --> outcome_unknown
    outcome_unknown --> published
    outcome_unknown --> failed_safe
    preparing --> failed_safe
    processing --> failed_safe
    claimed --> paused_auth
    failed_safe --> queued
    scheduled --> cancelled
    queued --> cancelled
    scheduled --> needs_attention
    needs_attention --> scheduled
```

Representative diagram; complete guards follow. Claim only eligible due scheduled/queued, parent live, current payload and destination. Increment claimFence. Preclaim unsubmitted scheduled/queued/paused_auth/failed_safe/needs_attention may be cancelled/replaced with expected revision, no active claim, submissionBarrier false. Replacement revalidates approval/account/caption/time and creates new payload; new now/schedule only by explicit confirmation. After claim no promise of cancellation. Worker checks token, account/epoch, rights and time immediately before submission. Stale/denied authorization before submission can safely pause. Container processing failure before media_publish is not proof of publication and may be safely retried only with confirmed no submission.

Persist submission_started barrier in transaction immediately before external publish POST. After barrier only authoritative provider confirmation permits published or definitive failed_safe; ambiguous response → outcome_unknown. Do not use elapsed time, lease loss or absent media list as proof of failure. Unknown retains barrier and unresolved unique index; reconcile even after retry deadline. Clear barrier only for confirmed no publication. Once late window exceeded without submission go needs_attention; require explicit new time/now, never silently post overdue on reconnect. Published/cancelled terminal, confirmed repost distinct intent. Certified failure can be abandoned by explicit cancellation. Preserve provider IDs/permalink if confirmed.

## 9. Transactions and atomic operations

Use native driver with transaction-capable Atlas/replica-set development deployment, primary reads, snapshot read concern/majority write concern for multi-record domain commands. Verify actual environment and SDK. Keep transaction short, sequential DB operations, IDs/hashes prepared once, no Gemini/ElevenLabs/R2/Meta calls inside retryable callback. MongoDB cannot transact external provider effects.

Parent read alone cannot guard concurrent deletion: every visible child-state admission or commit conditionally writes live parent (deletedAt:null) and increments contentRevision in transaction, creating write conflict with deletion. Worker derives owner from persisted job/intent. Exceptions: tombstoned cleanup/reconciliation-only records, never new visible content.

| ID | API mapping | Atomic writes / predicates |
|---|---|---|
| T01 | P02 | Receipt + project + blank draft + conversation; snapshot defaults |
| T02 | P04/P07/S03/S07 | Live parent, expected revision, nested IDs, safe validation; update draft/hash/revision mirror and current pointer where appropriate |
| T03 | S02/S04/S09/C02 | Live parent, no active slot; snapshot/job/command receipt/outbox, allocate message sequence if relevant |
| T04 | Planning/post-copy completion | Current stage/job fence; insert validated candidate/results/messages once; CAS post-copy revision; finish/release, no draft overwrite |
| T05 | G01 | Draft revision/hash, validation, applicable story approval; immutable storyboard/approval, preparing video + job + outbox/receipt |
| T06 | G07 | Exact source spec/hash; verified reuse and compatible changes; new preparing video/job, no provider speech/AI |
| T07 | Stage claim | CAS jobStages state/current fence/lease rules, increment fence, insert attempt + currentAttemptId |
| T08 | Stage completion | Current fence/attempt, expected input fingerprint and live parent; ready artifact refs + result |
| T09 | Preview-ready | Required verified speech/alignment/timing, valid duration; freeze spec/hash, update video, finish/release slot |
| T10 | G03 | Exact preview-ready spec, no active job, valid approval; preview approval + render job/outbox/receipt |
| T11 | Final-ready | Matching render/stage fence, verified QA/assets, no cancel/delete; ready video/latestReady pointer, finish/release |
| T12 | V04 | Same owner/project, ready exact output/spec, explicit review; unique final approval/receipt |
| T13 | G05/G06 | Expected job revision; conditional cancel or safe new attempt/claim/outbox/receipt, immutable input retained |
| T14 | C03 | CAS video postCopy revision, final approved video; update subrecord, no media hash change |
| T15 | I02 | Claim pending OAuth state by owner/session/hash/expiry; consume once; exchange outside transaction, verify provider identity; finalize connection under unique reservation and epoch/token CAS |
| T16 | U01/U04 | Live parent, approval/asset/account/time match; unresolved contentKey guard, immutable payload + intent CAS and receipt/outbox (if due); explicit repost check |
| T17 | U05 / scheduler claim | Same state/revision/no submission-barrier predicates; only one can win; update flags/grants or claimFence |
| T18 | Publication barrier | Current claim, payload, live parent and connection epoch/token health, time valid; persist request_started/barrier and conditional write connection fence |
| T19 | Publish result | Attempt/payload identity match; authoritative published or unknown; update evidence/flags (reconciliation allowed after tombstone) |
| T20 | P05 | Owner and project metadata revision; parent tombstone, request cancellation, cleanup job/outbox/receipt; gateway denies immediately |
| T21 | I04 | Connection revision CAS, disconnect block new submission; pause pending intents in bounded batches, set reconciliationOnly if needed, revoke grants |
| T22 | Resource slot | Reserve free global slot with owner uniqueness, current fence, attempt/deadline before compute |
| T23 | A01/A06 | A01 invitation claim and atomic activation/consumption; A06 independent auth name update or preference CAS |
| T24 | Operational limits | Atomic increment/upsert bucket and enforce threshold; nonce unique insertion before internal service authorization |

T18 conditionally writes connection revision/fence in addition to parent, so concurrent disconnect has a clear ordering. Completed barrier means publication may already happen; no rollback promise. U01 duplicate prevention includes transactional live-parent fence, unique unresolved index and lookup of confirmed contentKey prior to intentional repost. For replacement spanning videos, validate same project. If two concurrent commands inspect same existing confirmed record, unique unresolved contentKey allows one new intent. Reconciliation does not treat a duplicate user confirmation as permission to resubmit.

### 9.1 Example active job admission (design pseudocode)

```typescript
await session.withTransaction(async () => {
  const parent = await projects.findOneAndUpdate(
    { _id: projectId, ownerId, deletedAt: null,
      draftRevision: expectedDraftRevision, activeJobId: { $exists: false } },
    { $set: { activeJobId: jobId }, $inc: { contentRevision: 1 } },
    { session, returnDocument: 'after' }
  );
  if (!parent) throw domainConflict('PROJECT_BUSY_OR_SOURCE_CHANGED');
  await jobs.insertOne({ ...pinnedJob, activeSlot: true }, { session });
  await commands.insertOne(receipt, { session });
  await outbox.insertOne(event, { session });
});
```

Illustrative adapter must match pinned driver return shape; actual command first validates owner and distinguishes inaccessible resource from conflict. Idempotent receipt lookup/replay occurs inside acceptance sequence before new effect; unique indexes guard races. Terminal updates unset activeJobId only if equals this job and fence is current. No unrelated worker can release slot.

### 9.2 External effects and durable recovery

Outbox created with accepted job, claim dispatch lease, send stable eventId, mark sent. Crash after send may redeliver; workers inspect persisted job and stage claims. Exhausted dispatch becomes dead with diagnostic and restricted redrive same identity. Scan about every minute. Inngest returns IDs not large media.

Reserve attempt before provider/compute call; persist request-started state. Upload to attempt-specific deterministic key, recover verified object/manifest on crash, only mark ready after independent validation. Unknown provider response may have consumed quota; no automatic charged retry. Known safe transient attempts at most two retries within explicit budget, one planning schema repair, tune actual runtime. Initial lease 90s heartbeat 30s; render 15min and pipeline 30min provisional; waiting for user review no active job. Free slot only after compute ended. No distributed two-phase commit claim.

## 10. MongoDB validator example and invariant checks

Example excerpt only; actual migration includes all fields and nested unions from schemas:

```javascript
{
  $and: [
    {$jsonSchema: {
      bsonType: "object",
      required: ["_id","schemaVersion","ownerId","projectId","type","state",
                 "revision","stage","inputSnapshot","inputHash","executionAttempt",
                 "deadlineAt","createdAt","updatedAt"],
      properties: {
        schemaVersion: {enum:[1]},
        type: {enum:["brainstorm","storyboard","revision","prepare_preview",
                     "final_render","post_copy","cleanup"]},
        state: {enum:["queued","running","cancel_requested","cancelled",
                      "succeeded","needs_input","failed"]},
        revision: {bsonType:"int",minimum:1},
        activeSlot: {enum:[true]}
      }
    }},
    {$expr: {$eq:[
      {$ifNull:["$activeSlot",false]},
      {$and:[{$ne:["$type","cleanup"]},
             {$in:["$state",["queued","running","cancel_requested"]]}]}
    ]}}
  ]
}
```

Add required fields for preview_ready/rendering/validating/ready_for_review/approved spec/hash, final-ready output/QA hashes, approved final approval; failed records may have partial preparation. Add state-dependent asset ready fields, publish state/barrier/unresolved and schedule intervals. Schema enforces shape but services enforce immutable previous values and cross-document relations.

Read-only invariant scanner verifies active parent job ⇄ activeSlot, approvals pin exact hashes, video refs ready same-project assets, publish pointer matches latest payload revision, stage fence/attempt/lease and remote slot; no expired OAuth/grant authorized. Repair only projections (flags), never auto-approve or mark published without provider evidence. Record safe diagnostic and block dependent operation if inconsistent.

## 11. Query patterns and performance

| Query | Predicate and order |
|---|---|
| Project list P01 | ownerId, deletedAt:null, optional flag; updatedAt/_id DESC, limit+1 |
| Draft P06–P07 | ownerId/projectId+revision; exact live parent |
| Messages S01 | owner/project/conversation, sequence ASC |
| History S05/V01/U02 | owner/project, createdAt/_id DESC |
| Active job G04 | owner+ID with parent live; cleanup receipt/status exception |
| Scene cache | owner/project/kind/fingerprint/state:ready; verify objects |
| Due publish | state scheduled/queued, dueAt<=now, bounded batch, CAS claim |
| Unknown outcomes | state outcome_unknown, nextCheckAt<=now; reconcile never resubmit blindly |
| Media authorization | tokenHash, expiry/revocation, live parent, exact ready asset and intent state where applicable |
| Cleanup | owner/project/_id cursor; bounded idempotent batches |

API cursor signed with owner/filter/sort, not a snapshot; clients dedupe after update. Default 20/max 50, no full counts or huge lists. App projections omit large plan/text/post copy from cards. Use bounded MongoClient pool per warm Next.js server runtime; size against actual Atlas limits. Test explain on representative data before adding optional filter indexes. No sharding/Redis. Normal polls 2s visible/10s hidden, stop terminal, back off on limits. Initial guards consistent with API: planning 10/user/min; job reads 60/user/min; grants 30/user/min; stricter account free-use caps. Use provider dashboard and stage usage evidence, not dedicated billing tables.

## 12. Deletion, expiry, privacy and cleanup

Tombstone project first; immediate user/gateway denial by live-parent check even if grant not yet physically revoked. Already downloaded media/in-flight streams cannot be recalled. Request generation cancellation; old attempt cannot commit new visible output. Clean in batches only after writers stopped and reference graph permits. Revoke grants, cancel unclaimed schedules, reconcile submitted events with minimal provider/container IDs and encrypted credentials while needed. Do not delete media still required for an actual in-flight provider ingestion; remove once resolved or safe. No external published post deletion.

Remove unreferenced R2 keys idempotently (already-missing success), use attempt manifests and cleanup checkpoint. Remove private draft/messages/storyboards/video/receipts and provider artifacts once dependencies permit. Keep minimal cleanup job/receipt visible to owner through completion, then explicit purge can make GET 404. Unresolved external evidence retained even after content tombstone; scrub unnecessary source text/captions. Keep enough immutable identifiers/hashes to resolve exact post, do not retain full user content without need. No TTL on unresolved attempts/approval-dependent versions; OAuth/grants/nonces/rate buckets TTL only, synchronous expiry check. Diagnostic logs bounded and redacted, no bearer URLs/keys/full prompts. Rotate token encryption under tokenRevision CAS with key version; retain old decrypt key until migration completes. Restrict service-owned access; no anonymous public buckets. Complete database loss not restored by V1; surviving approved inputs can regenerate a new version, never silently redirect old schedules.

## 13. Schema migrations and engine reuse

Operator-run named/checksummed migrations with lease, checkpoint and status; separate privileges. Never run schema/index upgrades on every request. Pin supported Node/driver/auth/Remotion versions and actual transaction-capable DB. Create only needed milestone collections/validators/indexes; use supported auth migrations. Favor additive fields, reader compatibility, bounded backfill, duplicate check before unique constraints, then strict validation. Refuse altered applied checksum, no arbitrary deletion to resolve conflicts. Keep render build available for in-flight jobs; migration does not change their frozen spec.

Application record schemaVersion 1 is distinct from the engine schema version. Inspect and reuse existing engine Zod contracts, visual components, audio/timing logic, tests and fixtures. Use a tested adapter for category/theme names, visual union and plan identity. Historical local runs remain local by default; no migration of prototype data is required. If an explicit import is later needed, validate owner, provenance and artifacts, recompute hashes and require fresh user approval. Synthetic fixtures remain test-only. Retain CLI and local artifact store for development.

## 14. Acceptance tests and phase gates

Use structured, redacted application logs and existing job/attempt error records for diagnostics. No diagnosticEvents collection in initial V1; consider persistent searchable logs only if needed. Durable recovery and publication evidence remain mandatory.


| Test | Expected result |
|---|---|
| Two users / forged IDs | No cross-owner data or grant access |
| Invalid, expired, consumed invitation or disabled email | No unauthorized active session or generation |
| Concurrent invitation redemption | Only one activation; failed signup recoverable without unauthorized session |
| Independent settings updates | Name and preference results reported separately; stale preference revision rejected |
| Concurrent draft CAS | One writer succeeds, other conflict, text preserved |
| Duplicate expensive command | Same receipt/job, different body conflict |
| Concurrent content job | Exactly one accepted; unique index + parent pointer |
| AI returns after draft change | Immutable candidate, no overwritten draft |
| Approval stale hash | No speech/render work admitted |
| Prepare preview | Frozen spec only after measured duration + valid alignment |
| Preview/render split | No encoded output before explicit render approval |
| Appearance-only G07 | New preview, identical speech refs, zero provider calls |
| Approved MP4 final review | Exact spec/output hash, older history unchanged |
| Post-copy edit/AI race | CAS preserves newer manual copy; no video re-render |
| DB commit/event send crash | Persisted outbox recovered |
| Duplicate worker/stale fence | Only current attempt commits |
| Provider POST ambiguity | No blind repeat |
| Render slot lost while remote alive | No new slot until termination evidence |
| Deletion vs completion | Parent fence blocks resurrection |
| TTL delayed cleanup | Expired token/grant denied |
| OAuth state replay or cross-session | Denied |
| Account uniqueness | Two disconnected unreserved records allowed; duplicate active reservation denied |
| Disconnect/deletion vs submission barrier | Atomic ordering, no new post after confirmed pre-submit block |
| Same video/caption different time | contentKey dedupe or explicit U04, not second intent |
| Unknown Meta response | No blind repost, retain reconciliation |
| DST and seven-day bound | Validate local/offset/UTC and late window |
| Missing R2 asset | Block export/publication, safe new version |
| Migration interrupted | Resume checkpoint without duplicate writes |

Use real transaction/index/validation integration tests, not just mocks. Inspect schemas/indexes after migrations; test duplicate key → domain conflict; response serialization does not leak tokens. Phase 1 auth/projects/drafts; phase 2 plan/revision; phase 3 speech/timing/media/jobs/preview/render; phase 4 Instagram/post copy/publishing; phase 5 acceptance. Provider terms/account quotas, fresh premium visuals, both eligible Indian English voices and real 30/60/90 duration, hosted renderer benchmark and actual Meta delivery are separate evidence gates. Do not infer release readiness from successful schema tests.

## 15. API alignment, requirement mapping and implementation boundary

### 15.1 API families and persistence

| API IDs | Collections / atomic rules |
|---|---|
| A01–A08 | Auth, internalAccess, preferences, voiceSamples, capability config |
| P01–P07 | projects, drafts, conversations, commands, cleanup |
| S01–S07, S09 | messages, conversations, drafts, storyboards, jobs and stages |
| G01–G07 | storyboards, approvals, videos, jobs, stages, attempts, outbox |
| V01–V05 | videos, approvals, assets, mediaGrants, samples, caption artifacts |
| C01–C03 | video.postCopy, job and receipt |
| I01–I04 | oauthStates, instagramConnections, intent coordination |
| U01–U06 | publishIntents, publishPayloads, publishAttempts, commands, outbox, mediaGrants |
| Internal service routes | serviceNonces, grants, jobs, attempt verification |

Refinements to align before coding: separate contentKey from schedule-inclusive payloadHash; use distinct stage lease record; persist postCopy as subrecord; retain exact API DTO state/enum names and map engine spellings in adapter; A06 separates auth name updates from preference CAS. V05 voice sample is a guarded catalog exception. G07 is prepare_preview subtype, no new API job enum. U01 takes existing final approval (V04), which can share one UI confirmation flow. These are persistence/contract clarifications, not changes to feature scope.

### 15.2 All PRD requirements

| Requirement | Main persistence support |
|---|---|
| FR-01 Authentication/private account | Auth, internalAccess, preferences/ownership |
| FR-02 Dashboard/project persistence | projects, drafts, flags and cursor indexes |
| FR-03 Source input/configuration | InputConfig in draft and pinned plan |
| FR-04 Brainstorming | conversations/messages, job snapshot/results |
| FR-05 Gemini storyboard | storyboards, content hashes, story approval |
| FR-06 Hybrid visual animation | Existing registry/versioned validated plan |
| FR-07 Indian English narration | VoiceConfig, sample catalog, speech bindings |
| FR-08 Timeline/audio sync | alignment/timeline assets and measured QA |
| FR-09 Captions/themes | preset/config, overrides and render spec |
| FR-10 Manual/conversational editing | draft CAS, stable IDs/version lineage |
| FR-11 Background jobs/recovery | jobs, jobStages, attempts, outbox, slots |
| FR-12 Preview/render/export | video lifecycle, approvals, assets/grants |
| FR-13 Publishing assistant | bounded video.postCopy and context hash |
| FR-14 Instagram connection | OAuth state, encrypted connection and epoch |
| FR-15 Publish now | frozen payload, unique unresolved key, submission barrier |
| FR-16 One-time scheduling | dueAt/timezone/offset, claims and late window |

This design is the standalone VideoCraft AI V1 persistence contract. Verify the exact engine Zod union, fingerprint mapping, pinned auth adapter registration integration, MongoDB index/transaction compatibility, provider rights and quotas, hosted rendering and actual Meta delivery before enabling dependent capabilities. No database resource, migration, API call or code commit is implied by this document. Proceed to UI/UX design and milestone implementation after contract review.
