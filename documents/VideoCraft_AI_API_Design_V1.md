# VideoCraft AI — API Design
**Turn ideas into motion.**

Version 1.0 · 20 December 2026  
Status: Final V1 design baseline; endpoints are not implemented. Implementation gates in section 16 remain mandatory.  
Baseline: approved VideoCraft AI System Design V1, PRD and existing pipeline contracts.  
Database alignment: exact collection fields and indexes must be reconciled with the final Database Design before implementation.

## 1. Scope and architecture

Same-origin Next.js App Router route handlers under `/api`, backed by server-only domain services, Better Auth, MongoDB Atlas, Inngest, Gemini, ElevenLabs, Remotion, private Cloudflare R2 and Worker media gateway. Isolated rendering uses a local development adapter and Vercel Sandbox as the hosted candidate. No separate Express server, public developer API, billing subsystem or production Groq fallback.

V1 supports approved individual accounts, English educational/facts/motivational/storytelling content, 30/60/90-second targets, curated male/female English voices, manual and AI scene revisions, three themes and caption presets, interactive preview, final MP4, publishing assistant and one-time Instagram scheduling. Provider availability, licensing and free-budget gates remain mandatory.

```mermaid
flowchart LR
 Browser --> API[Next.js API]
 API --> Auth[Better Auth]
 API --> DB[(MongoDB)]
 DB --> Outbox --> Inngest --> Services[Domain services]
 Services --> Gemini
 Services --> ElevenLabs
 Services --> Renderer[Isolated Remotion renderer]
 Renderer --> R2[(Private R2)]
 Browser --> Gateway[Media Worker]
 Gateway --> API
 Gateway --> R2
 Services --> Meta
 Meta --> Gateway
```

## 2. Common HTTP contract

- HTTPS JSON, `Content-Type: application/json`; no uploads in V1. Maximum JSON body initially 256 KiB; reject before parsing. All strings are plain text. Validate path, query and nested body using shared Zod schemas; reject unknown mutation fields. Clients tolerate additive response fields.
- Secure HttpOnly session cookies, same-origin credentials, exact trusted Origin on browser mutations including auth. Private responses `Cache-Control: private, no-store`; no shared caching. Server generates `X-Request-Id` on every response. No provider secrets or raw errors.
- IDs are opaque strings, generated server-side. SHA-256 hashes are 64 lowercase hex; not authorization. UTC RFC3339 timestamps; local scheduling inputs separate. Revisions start at 1. Explicit null means absent in reads; omitted patch fields unchanged; null clears only explicitly nullable fields.
- Text limits count Unicode code points. Trim title/topic; preserve approved narration and its mapping. Canonical JSON hashes use pinned canonicalization/schema versions; array order significant. Do not silently change approved content.

Success: `{ "data": T, "meta": { "requestId": "req_example" } }`.
List: `{ "data": [T], "page": { "nextCursor": null, "hasMore": false }, "meta": { "requestId": "req_example" } }`.
Accepted operation (202):

```json
{"data":{"jobId":"job_example","resource":{"kind":"video","id":"vid_example"},"state":"queued","statusUrl":"/api/jobs/job_example"},"meta":{"requestId":"req_example"}}
```

Resource may be null for planning until candidate exists. Location header points to created resource/job. 202 means durably accepted, not completed. 204 has no body; OAuth redirects and media bytes are exceptions.

### 2.1 Pagination

`limit` 1–50, default 20; opaque signed cursor up to 2048 characters, bound to owner, route, filters and sort tuple, initial expiry 24h. Projects sort updatedAt DESC,id DESC; history createdAt DESC,id DESC; messages sequence ASC. Fetch limit+1. Invalid cursor 400. Live listing is not snapshot-isolated; deduplicate and refresh after mutations. Filters all/drafts/generating/ready/scheduled/published/needs_attention overlap; independent flags rather than a single project status.

### 2.2 Commands and concurrency

**K** in endpoint tables requires `Idempotency-Key` (UUID recommended, 16–128 printable ASCII). Scope owner+method+normalized path. Atomically store canonical validated request hash, accepted result, pinned inputs, job and outbox where applicable. Same key/body replays original result with `Idempotency-Replayed: true`; different body 409 IDEMPOTENCY_KEY_REUSED; in-progress receipt 409 COMMAND_IN_PROGRESS with Retry-After. Check authorization before replay; deletion receipt is the only deleted-project exception. Failed pre-acceptance validation does not consume key. No short TTL for accepted commands while side effects remain unresolved.

CAS mutations require expected revision; stale returns 409 REVISION_CONFLICT with current revision/reload URL. Project metadata, draft, job, preferences, post copy, connection and publish intent revisions are independent. One active content job per project, including brainstorm, planning, revisions, preparation, rendering and post copy; publishing independent. Draft editing does not cancel or mutate pinned work. Never repeat a command with a new key merely because response was lost.

## 3. Authentication and preferences

Use supported Better Auth email/password and MongoDB adapter. Facade must forward cookies and prevent bypass via native routes. Approved-email admission checked at registration and all private requests/worker startup. No public onboarding or custom password database. For V1, the operator verifies the email owner out of band before enabling that address for registration. The operator provides a single-use, expiring invitation secret through the verified channel; the server stores only its hash and binds it to the approved email. Registration consumes the invitation atomically with account activation using the supported Better Auth integration; failed registration must not consume it irrecoverably. No pending admission state or public admission dashboard. Generic auth failures; operator-assisted recovery. Initial seven-day session maximum, server-controlled renewal, no browser-readable token. Sign-out clears client state but accepted jobs continue. Disabled access blocks new work, cancels queued generation, pauses unclaimed publishing and reconciles submitted actions.

| ID | Method/path | Request | Success |
|---|---|---|---|
| A01 | POST /api/session/sign-up | email, password, name, invitation | 201 SessionView + cookie; generic 403 REGISTRATION_NOT_ALLOWED otherwise |
| A02 | POST /api/session/sign-in | email,password | 200 SessionView + cookie |
| A03 | GET /api/session | — | 200 SessionView |
| A04 | POST /api/session/sign-out | {} | 204, clear cookie even if expired |
| A05 | GET /api/preferences | — | 200 Preferences |
| A06 | PATCH /api/preferences | expectedRevision, name?, timezone?, defaultVoicePreset? | 200 Preferences |
| A07 | GET /api/voices | — | 200 verified preset catalog |
| A08 | GET /api/capabilities | — | 200 Capabilities |

A07 exposes the actual narrator label and accent. The catalog maps the existing `indian-english-male` and `indian-english-female` preset IDs to Rohan and Meera respectively, both Indian English. Those IDs remain stable for draft and pipeline compatibility. Preview availability requires an approved sample that matches the configured provider voice and model.

Email <=254, password <=128; initial registration minimum 12 characters, name 1–100. Login generic INVALID_CREDENTIALS; rate limit initial 5 failed attempts/15min/email hash, 30/IP hash. Invitation is never logged or returned; rate-limit registration attempts using the same initial thresholds as sign-in. Registration denial generic; do not expose allowlist. Recovery through operator, no public reset route. SessionView `{user:{id,email,name},expiresAt,workspaceId,capabilities:{planning,preparation,rendering,instagramPublishing}}`; workspaceId equals user ID. Preferences `{revision,name,timezone,defaultVoicePreset}`; timezone IANA; default changes affect new projects only. Voice catalog returns `{preset,label,accent,available,sampleAssetId,unavailableReason}` for male/female presets; no arbitrary provider IDs, no silent substitution. Samples only from authorized catalog. Capabilities includes enabled components/versions, engine schema versions, categories, targetSeconds [30,60,90], themes, caption presets, limits, capability availability/reasons and post caption maximum. Never claim quota availability without evidence.

## 4. Shared domain schemas

Notation: `?` optional, `|` union. These are public DTOs, not database documents. All IDs are strings; timestamps strings; hashes SHA-256. Internal object keys, provider tokens, raw alignment URLs and lease tokens excluded.

```typescript
type Category = 'educational'|'interesting_facts'|'motivational'|'storytelling';
type TargetSeconds = 30|60|90;
type Theme = 'clean_light'|'dark'|'vibrant';
type CaptionPreset = 'minimal'|'bold'|'highlighted';
type InputConfig = {topic:string; notes:string; script:string; audience:string;
 category:Category; targetSeconds:TargetSeconds; voicePreset:string;
 theme:Theme; captionPreset:CaptionPreset};
type FieldIssue = {path:string; code:string; message:string};
type ProjectView = {id:string; title:string; revision:number; draftRevision:number;
 conversationId:string; currentStoryboardId:string|null; selectedVideoId:string|null;
 latestReadyVideoId:string|null; activeJobId:string|null;
 flags:{drafts:boolean;generating:boolean;ready:boolean;scheduled:boolean;published:boolean;needsAttention:boolean};
 createdAt:string;updatedAt:string};
type DraftView = {projectId:string; revision:number; config:InputConfig;
 editablePlan:StoryboardPlan|null; sourceStoryboardId:string|null; contentHash:string;
 stale:boolean; validation:{valid:boolean;issues:FieldIssue[]};updatedAt:string};
type StoryboardView = {id:string;projectId:string;parentId:string|null;
 sourceDraftRevision:number;state:'review_ready'|'approved';content:StoryboardPlan;
 contentHash:string;storyHash:string;estimatedDurationSeconds:number;
 warnings:FieldIssue[];changedSceneIds:string[];changeSummary:string|null;approvalId:string|null;createdAt:string};
type ApprovalView = {id:string;kind:'story'|'preview'|'final';subjectId:string;subjectHash:string;approvedAt:string};
```

### 4.1 Storyboard and engine boundary

Application envelope carries config, schemaVersion, title, learning objective, sources, ordered scenes and warnings. Each scene carries stable ID, purpose/title, narration blocks, estimated seconds, pronunciation mapping, visual mode (registered component/version/validated props OR bounded declarative vector data), motion events/presets and exact phrase/occurrence cues. Existing engine schema is authoritative for exact nested visual fields: inspect current Zod registry and reuse it rather than inventing an incompatible replacement. API exposes its pinned version via capabilities. Before implementing storyboard routes, locate the existing engine Zod schema in the repository, record its exact module path and exported symbol in the shared contract package, pin its version, and infer StoryboardPlan from that schema. Add round-trip fixtures for draft, candidate and preview payloads; do not implement against a guessed schema. No arbitrary JS, HTML, CSS, URLs or executable expressions. Semantic references and geometry validated; no irrelevant asset substitutions. Initial system bounds: max 12 scenes, 60 objects and 120 events per scene, path length 4000, group depth 4; stricter existing registry limits apply. Topic <=2000; combined notes/script <=20000; audience <=200; title <=100. Empty draft strings allowed, meaningful topic or script required before planning. Sources and charts must distinguish provided facts from illustrative data. Exact engine schema migration and canonical hash test vectors are implementation gates.

### 4.2 Jobs and video versions

```typescript
type JobType = 'brainstorm'|'storyboard'|'revision'|'prepare_preview'|'final_render'|'post_copy'|'cleanup';
type JobState = 'queued'|'running'|'cancel_requested'|'cancelled'|'succeeded'|'needs_input'|'failed';
type JobView = {id:string;projectId:string;type:JobType;state:JobState;
 stage:'queued'|'planning'|'visuals'|'speech'|'compile'|'render'|'validate'|'finalize'|'cleanup';
 revision:number;attempt:number;progress:{completedScenes:number|null;totalScenes:number|null;renderPercent:number|null};
 result:JobResult|null;error:OperationError|null;inputRequest:InputRequest|null;
 actions:{cancel:boolean;retry:boolean};createdAt:string;updatedAt:string;finishedAt:string|null};
type JobResult = {kind:'ideas';suggestions:{id:string;topic:string;hook:string;angle:string;takeaway:string}[]}
 | {kind:'storyboard';storyboardId:string;requiresApply:true}
 | {kind:'preview'|'video';videoId:string} | {kind:'post_copy';videoId:string;revision:number}
 | {kind:'cleanup';externalOutcomePending:boolean};
type OperationError = {code:string;message:string;retryable:boolean;correlationId:string};
type InputRequest = {code:string;message:string;sceneIds:string[];candidateStoryboardId:string|null};
type VideoView = {id:string;projectId:string;storyboardId:string;parentVideoId:string|null;
 state:'preparing'|'preview_ready'|'rendering'|'validating'|'ready_for_review'|'approved'|'failed'|'cancelled';
 renderSpecHash:string|null;outputHash:string|null;outputAssetId:string|null;
 durationSeconds:number|null;width:1080;height:1920;fps:30;
 voice:{preset:string;label:string;accent:string};theme:Theme;captionPreset:CaptionPreset;
 storyApprovalId:string;previewApprovalId:string|null;finalApprovalId:string|null;
 qa:{passed:boolean;checks:Record<string,boolean>}|null;createdAt:string};
```

Progress percent only for measured rendering, otherwise null. needs_input terminal for execution; releases slot. No fabricated overall progress. Failed render retains prepared spec for safe retry and prior ready exports remain accessible. Final approval binds canonical `{renderSpecHash,outputHash}`; preview approval binds exact renderSpecHash; story approval binds storyHash and reviewed configuration/content snapshot.

## 5. Projects, drafts and manual editing

All endpoints require enabled session and owner/project relationship unless explicitly public auth/callback/service. Foreign or deleted resources return 404. All GET bodies absent.

| ID | Method/path | Request | Success |
|---|---|---|---|
| P01 | GET /api/projects | filter,limit,cursor | 200 list ProjectView |
| P02 | POST /api/projects **K** | title? (default Untitled video) | 201 ProjectView + blank draft/conversation |
| P03 | GET /api/projects/:id | — | 200 ProjectView |
| P04 | PATCH /api/projects/:id | expectedRevision,title?,selectedVideoId? | 200 ProjectView |
| P05 | DELETE /api/projects/:id **K** | expectedRevision,confirm:true | 202 cleanup job |
| P06 | GET /api/projects/:id/draft | — | 200 DraftView |
| P07 | PATCH /api/projects/:id/draft | expectedRevision,changes:{config?:partial InputConfig,editablePlan?:StoryboardPlan or null} | 200 DraftView |

P07 is the single manual editing endpoint. The frontend edits, reorders or removes scenes locally and submits the complete editablePlan with expectedRevision. The server compares with the saved plan, validates stable IDs, rejects duplicate IDs and unknown additions (manual scene creation is outside V1), and rejects removal of the last scene. Reordering alone must be an exact permutation. Explicit null clears the entire working plan; omission leaves it unchanged. Validate the full payload against the body limit and shared engine schema. All scene edits validate references, report unresolved cues and mark affected approval stale; incomplete safe drafts may save with issues, unsafe geometry rejected. No TTS or AI on manual edits. P07 configuration change invalidates affected plan; theme/preset only may preserve semantic approval after verified diff. P04 selected video must belong to project and be ready/approved; selection is not approval. P05 tombstones immediately, revokes grants, cancels queued jobs/unclaimed intents and reconciles submitted publication before physical cleanup. Original deletion receipt remains readable; no resurrection or external post deletion.

Example autosave:
```json
{"expectedRevision":3,"changes":{"config":{"topic":"How solar panels work","category":"educational","targetSeconds":30,"theme":"dark","captionPreset":"highlighted"}}}
```

## 6. Brainstorm, storyboard, conversation and revisions

| ID | Method/path | Request | Success |
|---|---|---|---|
| S01 | GET /api/projects/:id/messages | conversationId,limit,cursor | 200 ordered message list |
| S02 | POST /api/projects/:id/brainstorm **K** | expectedDraftRevision,prompt (1–2000) | 202 ideas job (3–5 suggestions) |
| S03 | POST /api/projects/:id/ideas/select **K** | expectedDraftRevision,jobId,ideaId | 200 DraftView |
| S04 | POST /api/projects/:id/storyboards **K** | expectedDraftRevision | 202 storyboard job |
| S05 | GET /api/projects/:id/storyboards | limit,cursor | 200 storyboard summaries |
| S06 | GET /api/storyboards/:id | — | 200 StoryboardView |
| S07 | POST /api/projects/:id/draft/apply **K** | expectedDraftRevision,storyboardId,expectedContentHash | 200 DraftView |
| S09 | POST /api/projects/:id/revisions **K** | expectedDraftRevision,source:{kind,id,hash},instruction (1–4000),sceneId? | 202 revision job |

Message DTO `{id,conversationId,sequence,role:'user'|'assistant',text,sourceStoryboardId,sourceVideoId,jobId,createdAt}`. Persist user message and job atomically; deduplicate assistant result by job. S07 applies either a new candidate or an older saved storyboard as a working copy; both Apply and Restore use this route. Validate same owner/project, source hash and expected draft revision. Preserve immutable history and existing schedules. AI candidates never overwrite newer drafts. Discard means leave candidate unapplied; no separate deletion route needed. S03 selects only a saved same-project brainstorm result. S09 source kind storyboard uses contentHash, video uses renderSpecHash. AI revision returns candidate for explicit application; no automatic speech/render. Semantic diff decides whether story approval may be inherited; facts, relationships, narration, pronunciation, reorder/delete require new story review. Voice changes require explicit new configuration approval and all speech regenerated. Appearance-only changes reuse compatible speech. Gemini sole production planner, compact context, at most one schema repair within budget. Invalid response needs_input, no developer correction in production. No model instruction can publish.

## 7. Prepare preview, final rendering and jobs

| ID | Method/path | Request | Success |
|---|---|---|---|
| G01 | POST /api/projects/:id/prepare-preview **K** | expectedDraftRevision,expectedContentHash,approve:true | 202 video/preparation job |
| G02 | GET /api/videos/:id/preview | — | 200 PreviewView |
| G03 | POST /api/videos/:id/render **K** | expectedRenderSpecHash,approve:true | 202 final render job |
| G04 | GET /api/jobs/:id | — | 200 JobView |
| G05 | POST /api/jobs/:id/cancel **K** | expectedRevision | 200 JobView |
| G06 | POST /api/jobs/:id/retry **K** | expectedRevision,acknowledgePossibleProviderRepeat? | 202 same job/new attempt |
| G07 | POST /api/videos/:id/appearance **K** | expectedRenderSpecHash,theme?,captionPreset?,captionOverrides? | 202 new preview version/job |

G01 freezes reviewed plan, voice/model configuration and story approval, creates video and outbox transactionally. Validate current draft/hash, voice rights, budget, cues and semantic plan. Speech per scene, reuse verified fingerprints only within owner/project; compile actual decoded duration and timing. Target bands 27–30,54–60,81–90 seconds; hard max 90. Outside band -> needs_input, no final render. No synthetic timestamps or silent speed/truncation. Preview readiness releases project slot. G02 returns `{videoId,renderSpecHash,compositionId,registryVersion,compilerVersion,width,height,fps,totalFrames,timeline,assets:[{assetId,sceneId,kind}]}`; timeline is validated browser-safe projection of pinned spec, no raw keys. Audio access via asset grants. Player uses same trusted composition as final render. No MP4 produced at preparation.

G03 accepts only preview_ready exact spec; records preview approval and queues isolated render, no Gemini/TTS. Validate current build availability, asset integrity, rights and budget. Final output must pass decode, profile, frame count, duration, audio/caption/layout QA. Ready_for_review is not final approval. G07 creates new immutable preview, reuses speech/timing when compatible, validates style and caption spans; no AI/TTS, no auto render. New preview and final approvals required. Old output/schedule unaffected.

For narration, voice or scene-order changes after preview, save via P07, review the updated draft and invoke G01 again. Manual narration edits require no Gemini call unless the user explicitly requests replanning; regenerate speech only for changed fingerprints. Voice changes require new configuration approval and regenerate all speech. Reordering or deleting scenes reuses unchanged scene audio and recompiles timing; new story review is required. AI rewrites use S09 and S07, then G01; unchanged speech is reused. Theme and caption-only changes use G07 without Gemini or TTS. In all cases revalidate cues, duration and layout, and preserve prior outputs.

G05 queued may cancel immediately; running cancel_requested; terminal conflict. In-flight calls may consume quota; late results cannot become active. G06 reuses pinned inputs and verified caches; definite failures only or explicitly acknowledged ambiguous provider repeat within authorized budget. No blind retry for unknown Meta outcome. Needs_input requiring new content uses new draft/prepare. Cleanup cannot be cancelled. Poll ~2s visible/~10s hidden, stop terminal; coalesce tabs and back off on 429.

## 8. Video history, captions, final approval and media

| ID | Method/path | Request | Success |
|---|---|---|---|
| V01 | GET /api/projects/:id/videos | limit,cursor | 200 list VideoView |
| V02 | GET /api/videos/:id | — | 200 VideoView |
| V03 | GET /api/videos/:id/captions | — | 200 timed caption view |
| V04 | POST /api/videos/:id/approve **K** | expectedRenderSpecHash,expectedOutputHash,approve:true | 200 ApprovalView |
| V05 | POST /api/assets/:id/access | purpose:'preview' or 'download' | 200 {url,expiresAt,contentType,bytes} |

Caption view `{videoId,renderSpecHash,scenes:[{sceneId,speechFingerprint,captions:[{id,sourceStart,sourceEnd,text,startFrame,endFrame}]}]}`. G07 captionOverrides array `{sceneId,speechFingerprint,sourceStart,sourceEnd,displayText}` max 100, text <=200; half-open Unicode code-point offsets in original narration, scene-local frame bounds. No overlaps, unknown spans or meaning changes. Reflow using measured font widths; speech changes invalidate overrides. V04 pins exact MP4 bytes/spec. Download allowed for validated permitted ready-for-review output without publication approval. Preview is not downloadable MP4. V05 verifies owner/parent/purpose/rights, returns short-lived grant (~10 min), not raw R2 URL. Public samples only configured catalog. Expiry refresh preserves playback, never regenerates.

Gateway `GET|HEAD /media/:grantToken`: 200/206 single byte range, 416 invalid/multiple ranges, generic 404 expired/revoked/unknown. Content-Type/Length/Range, Accept-Ranges, safe disposition, no-store, no-referrer, exact allowed origins. Check authorization every request; revoke subsequent access, cannot recall bytes. Meta ingestion grant is separate, intent-scoped and created near delivery, shortest verified lifetime (up to 24h candidate).

## 9. Publishing assistant and Instagram connection

| ID | Method/path | Request | Success |
|---|---|---|---|
| C01 | GET /api/videos/:id/post-copy | — | 200 PostCopy or null |
| C02 | POST /api/videos/:id/post-copy **K** | expectedOutputHash,instruction? <=1000,regenerate?:boolean | 202 job, or 200 cached copy |
| C03 | PATCH /api/videos/:id/post-copy | expectedRevision,changes:{title?,caption?,hashtags?,cta?} | 200 PostCopy |
| I01 | POST /api/instagram/connect | returnProjectId? | 200 {authorizationUrl,expiresAt} |
| I02 | GET /api/instagram/callback | code,state OR error,state | 303 safe relative return route |
| I03 | GET /api/instagram/connection | — | 200 ConnectionView or null |
| I04 | DELETE /api/instagram/connection **K** | expectedRevision,confirmPausePending:true | 200 connection + pausedIntentCount,reconciliationPending |

PostCopy `{videoId,revision,contextHash,title,caption,hashtags:string[],cta,updatedAt}`. C02 requires approved final video; one bounded Gemini request when explicitly requested, reuse unchanged context unless regenerate. C03 manual edits no AI. Initial title <=100, caption <=2200, hashtags <=30 entries each <=100, CTA <=300; actual combined outgoing caption must obey configured provider constraints. No silent truncation, no invented Meta title field. User reviews exact outgoing text; title may remain suggestion. Post copy never triggers publishing or alters frozen intent.

ConnectionView `{id,revision,state:'connected'|'expiring'|'reconnect_required'|'disconnected',account:{id,username,type:'BUSINESS'|'CREATOR'}|null,destinationEpoch,expiresAt,publishingAvailable,pendingIntentCount}`. OAuth state random, hashed, session-bound, one use, 10min expiry; validate state/session/redirect and server-side exchange, eligible professional account/scopes. No raw tokens in browser. One active destination per owner and no destination shared among active owners. Encrypt tokens with key version; refresh CAS. Disconnect pauses pending work; retain only reconciliation credentials where required. Same-account reconnect renews credentials, not approval; different account increments epoch and requires explicit replacement. Block account switch while old submitted outcome unresolved. Verify actual Meta login family/version/permissions/app review during implementation.

## 10. Publish now and one-time scheduling

```typescript
type Destination = {connectionId:string;instagramUserId:string;destinationEpoch:number};
type ScheduleInput = {localTime:string;timezone:string;utcOffset:string};
type PublishPayload = {videoId:string;videoApprovalId:string;expectedOutputHash:string;destination:Destination;caption:string};
type PublishState = 'scheduled'|'queued'|'claimed'|'preparing'|'processing'|'submitting'|'published'|'paused_auth'|'failed_safe'|'outcome_unknown'|'needs_attention'|'cancelled';
type PublishIntentView = {id:string;projectId:string;revision:number;state:PublishState;
 payloadId:string;payloadHash:string;videoId:string;assetHash:string;
 destination:Destination & {usernameAtApproval:string};caption:string;
 schedule:(ScheduleInput & {scheduledAtUtc:string})|null;publishedAt:string|null;
 providerMediaId:string|null;permalink:string|null;error:OperationError|null;
 actions:{edit:boolean;cancel:boolean;retry:boolean;reconnect:boolean};createdAt:string;updatedAt:string};
```

| ID | Method/path | Request | Success |
|---|---|---|---|
| U01 | POST /api/publish-intents **K** | projectId,payload,mode:'now' or 'schedule',schedule?,confirm:true,repostOfIntentId? | 201 new PublishIntentView; 200 existing identical unresolved intent |
| U02 | GET /api/projects/:id/publish-intents | limit,cursor | 200 history |
| U03 | GET /api/publish-intents/:id | — | 200 PublishIntentView |
| U04 | PATCH /api/publish-intents/:id **K** | expectedRevision,payload,mode,schedule?,confirm:true | 200 new frozen payload revision |
| U05 | POST /api/publish-intents/:id/cancel **K** | expectedRevision | 200 PublishIntentView |
| U06 | POST /api/publish-intents/:id/retry **K** | expectedRevision,confirm:true | 200 PublishIntentView |

UI may call V04 then U01 from one explicit final-review/publish confirmation flow, preserving distinct approval records; do not hide approval. Schedule required only for schedule mode, forbidden for now. Local time YYYY-MM-DDTHH:mm, IANA timezone and explicit offset; server validates DST gaps/ambiguity, returns valid offsets for ambiguous times. Minimum 5 minutes, maximum 7 days from acceptance. Timezone preference → browser → Asia/Kolkata. Initial late/retry window 15min; no surprise overdue posting. Minute-based scanner, browser may close. Meta processing may delay visibility.

Freeze approved video/asset hash, destination/epoch, exact caption and time. Same unresolved payload deduplicates even different keys (200 existing intent); same-key replay preserves the original status and response; conflicting schedule returns 409 PUBLISH_INTENT_EXISTS; explicit U04 required. Confirmed repost needs new confirmation and repostOfIntentId. Claim/cancel/edit use atomic state+revision. After claim no guaranteed cancellation; return conflict. Worker rechecks rights, account, quota, asset, approval and lateness, persists container ID and submission-started barrier before publish. Ambiguous submission -> outcome_unknown, reconcile authoritative evidence, never blind retry or replacement. U06 only definite safe failure within window. After expiry require new explicit time/now approval via U04 if no submission occurred. Reconciliation continues beyond window. No automatic repost or exactly-once promise.

Example schedule (illustrative IDs/hash):
```json
{"projectId":"prj_example","payload":{"videoId":"vid_example","videoApprovalId":"apr_example","expectedOutputHash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","destination":{"connectionId":"igc_example","instagramUserId":"17841400000000000","destinationEpoch":1},"caption":"Solar energy explained. #SolarEnergy"},"mode":"schedule","schedule":{"localTime":"2026-12-22T18:00","timezone":"Asia/Kolkata","utcOffset":"+05:30"},"confirm":true}
```
Returns scheduledAtUtc 2026-12-22T12:30:00.000Z if accepted within bounds.

## 11. Errors and client behavior

```json
{"error":{"code":"REVISION_CONFLICT","message":"This draft changed in another tab.","requestId":"req_example","retryable":false,"details":{"currentRevision":5,"reloadUrl":"/api/projects/prj_example/draft"}}}
```

Validation errors may include `fieldErrors:[{path,code,message}]`; details allowlisted, never raw provider responses. Global errors apply to every endpoint.

| HTTP | Codes | Client behavior |
|---|---|---|
| 400 | MALFORMED_JSON, INVALID_CURSOR, INVALID_QUERY | Correct input |
| 401 | UNAUTHENTICATED, SESSION_EXPIRED, INVALID_CREDENTIALS | Sign in, reload existing resources |
| 403 | ACCESS_DISABLED, ORIGIN_NOT_ALLOWED, RIGHTS_RESTRICTED, REGISTRATION_NOT_ALLOWED | Explain restriction; no bypass |
| 404 | NOT_FOUND | Generic inaccessible resource |
| 409 | REVISION_CONFLICT, HASH_MISMATCH, SOURCE_CHANGED | Refetch and review |
| 409 | PROJECT_BUSY, COMMAND_IN_PROGRESS, IDEMPOTENCY_KEY_REUSED | Observe existing operation or correct key |
| 409 | JOB_TERMINAL, JOB_NOT_RETRYABLE, REPEAT_ACK_REQUIRED | Review permitted actions |
| 409 | DESTINATION_CHANGED, RECONNECT_REQUIRED, CONNECTION_RECONCILIATION_PENDING | Reconnect/reapprove as permitted |
| 409 | INTENT_ALREADY_CLAIMED, OUTCOME_UNKNOWN, ALREADY_PUBLISHED, PUBLISH_INTENT_EXISTS, RETRY_WINDOW_EXPIRED, INTENT_NOT_RETRYABLE | Observe/reconcile or explicitly approve safe new action |
| 413/415 | PAYLOAD_TOO_LARGE, UNSUPPORTED_MEDIA_TYPE | Correct body |
| 422 | VALIDATION_FAILED, INVALID_DRAFT, INVALID_SCENE, INVALID_SPAN, CAPTION_MEANING_CHANGE | Correct content |
| 422 | VOICE_UNAVAILABLE, PREVIEW_NOT_READY, VIDEO_NOT_READY, VIDEO_NOT_APPROVED, ASSET_NOT_READY | Complete prerequisite |
| 422 | INVALID_TIMEZONE, INVALID_SCHEDULE, AMBIGUOUS_LOCAL_TIME, NONEXISTENT_LOCAL_TIME | Correct schedule |
| 429 | RATE_LIMITED, BUDGET_LIMIT_REACHED | Honor Retry-After if supplied; do not upgrade |
| 503 | INTEGRATION_UNAVAILABLE, SERVICE_UNAVAILABLE | Wait; retry identical command key if appropriate |
| 500 | INTERNAL_ERROR | Show request ID; refetch before repeat |

After acceptance, provider failures are represented in JobView/PublishIntentView (GET returns 200), including PROVIDER_AUTH, PROVIDER_QUOTA, PROVIDER_TEMPORARY, PROVIDER_REJECTED, PROVIDER_OUTCOME_UNKNOWN, UNSUPPORTED_VISUAL, INVALID_ALIGNMENT, DURATION_OUT_OF_RANGE, LAYOUT_OVERFLOW, RENDER_FAILED, ASSET_MISSING, OUTPUT_INVALID. No raw stack trace. Initial safeguards: 10 planning commands/user/min, 60 job polls/user/min, 30 grants/user/min, stricter actual budget limits. Retry-After authoritative. No credit ledger or paid upgrade.

## 12. Internal service interfaces and durability

| Interface | Authentication/input | Result |
|---|---|---|
| /api/inngest | Official signed SDK handler; event contains eventId and jobId or intentId | SDK transport, persisted domain claim required |
| POST /api/internal/media-authorize | Service HMAC over method/path/body hash/timestamp/nonce; 30s skew, replay protection; token,method,range? | Exact object key, type, bytes, disposition or generic 404 |
| Render adapter start/status/cancel/collect | Trusted server, attempt ID, fencing token, pinned spec/build, scoped transfers and deadline | Attempt-specific progress/result manifest, hashes and QA |
| Optional render callback | Attempt-scoped authentication, attempt ID and manifest reference | Acknowledgment only; supervisor verifies before Ready |
| Operator CLI | Restricted operator credentials | Admission/recovery, redacted diagnostics and verified reconciliation |

No arbitrary ownerId/service command or object key lookup. Internal routes deny public CORS; nonce expiry checked synchronously. Render runtime receives no DB/provider/session secrets. Persist outbox with command acceptance; dispatch after commit and scan pending events approximately every minute. Duplicate deliveries check persisted claims; stage attempt leases/fencing prevent stale commits. No external call in transaction. Persist provider request-started barrier before submission, recover verified artifacts before retry. Safe retries initially at most two within budget; one schema repair maximum. Ambiguous outcomes require explicit review. Initial 90s lease/30s heartbeat, 15min render/30min active pipeline deadlines subject to runtime benchmark; waiting for approval is not active execution. One hosted render globally initially, max one per owner; two executing stages per owner, speech sequential per video. Actual provider/runtime limits must be verified. Cleanup checks references and active writers; retain unresolved external evidence.

## 13. End-to-end client flows

```mermaid
sequenceDiagram
 participant U as Creator
 participant A as API
 participant J as Background workflow
 U->>A: Save draft and request storyboard
 A-->>U: 202 job ID
 A->>J: Dispatch durable planning
 U->>A: Poll and apply candidate
 U->>A: Approve and prepare preview
 A->>J: Speech and timeline
 U->>A: Poll and load preview spec/audio grants
 U->>U: Review Remotion Player
 U->>A: Approve preview and render final
 A->>J: Isolated render and QA
 U->>A: Poll and play MP4
 U->>A: Approve final and optionally publish/schedule
```

Create: A01/A02 → P02 → P07 → optional S02/S03 → S04 → G04 → S06/S07 → G01 → G04 → G02/V05 → G03 → G04 → V02/V05. Three primary production actions: Approve & Prepare Preview, Render Final Video, Publish / Schedule. Final review approval is distinct persisted evidence, not necessarily a separate screen. Download independent of Instagram.

Revise: P07 or S09/S07 → G01 with verified reuse; appearance-only G07 → new preview → G03. Restore S07 creates working copy; never changes old schedule. Publish: V04 → optional C02/C03 → I03/I01 if needed → U01 → U03. Refresh/session expiry: A03, sign in, reload existing job/intent, never blindly resubmit. Autosave debounce ~1s, await save before approval. Preserve unsaved edits on conflict.

## 14. Acceptance tests and implementation order

| Phase | Contracts and evidence |
|---|---|
| Foundation | A/P routes, two-owner isolation, admission bypass denial, session expiry, CAS, pagination, deletion |
| Idea/storyboard | S routes, categories/targets, valid/invalid AI data, manual edits, candidate conflict, immutable approval |
| Preview/export | G/V routes, actual speech duration bands, cached unaffected scenes, no TTS on appearance, preview/render parity, range/expiry, QA, cancellation and recovery |
| Publishing | C/I/U routes, OAuth replay, account collision, exact frozen payload, seven-day limit, DST, claim/cancel race, unknown outcome, safe retry |
| Release | All routes success/error envelopes, unknown fields, idempotency replay, foreign nested IDs, deleted parents, outbox recovery, fencing, free-budget and rights gates |

Test implemented shared Zod contracts against this document before dashboard integration. Machine-readable OpenAPI generation is optional later tooling, not a V1 dashboard prerequisite. This Markdown is not an OpenAPI specification or proof of implementation. UI handoff must include save/conflict, unavailable voices, candidate comparison, real job stages, preview vs MP4, previous ready output, rights/quota blockers, schedule timezone and unknown publication outcome. No fake progress or unavailable actions.

## 15. PRD traceability

| Requirement | API coverage |
|---|---|
| FR-01 Authentication/private account | A01–A04 |
| FR-02 Dashboard/project persistence | P01–P07 |
| FR-03 Source input/configuration | A05–A08, P07 |
| FR-04 Brainstorming | S02–S03 |
| FR-05 Gemini storyboard | S04–S07 |
| FR-06 Hybrid visual animation | A08, section 4.1, G01–G03 |
| FR-07 English narration | A07, P07, G01 |
| FR-08 Timeline/audio sync | G01–G02, V03 |
| FR-09 Captions/themes | P07, G07, V03 |
| FR-10 Manual/conversational editing | P07, S01/S07/S09 |
| FR-11 Jobs/progress/recovery | G04–G06, section 12 |
| FR-12 Preview/render/export | G01–G03, V01–V05 |
| FR-13 Publishing assistant | C01–C03 |
| FR-14 Instagram connection | I01–I04 |
| FR-15 Publish now | U01–U06 |
| FR-16 One-time scheduling | U01–U06, section 10 |

## 16. Decisions and unresolved implementation gates

Use separate preview preparation and final render, restricted registration, category/duration/theme/caption settings, a common draft editing endpoint, structured post copy and seven-day schedule bound. Use one shared engine contract. Gemini is the sole production planner; no new paid service is required by this design. Route names, enum spellings and response contracts are V1 design decisions; initial text/rate limits are configurable safeguards, not already implemented behavior. Retired endpoint identifiers are intentionally not reused. Final DB schema/index/transaction alignment and exact existing engine Zod payload inspection remain required; the current document intentionally does not invent nested engine fields. Verify Better Auth facade, Gemini fresh plan quality, two eligible voices and rights, duration, hosted render/free budget, R2/Worker, Inngest and Meta setup before enabling affected capabilities. No provider calls, repository changes or deployment were performed for this design.
