# VideoCraft AI — Application System Design
**Turn ideas into motion.**

| Document information | Decision |
|---|---|
| Version | 1.1 |
| Date | 20 December 2026 |
| Status | Proposed implementation baseline for approval |
| Product baseline | VideoCraft_AI_PRD_V1.md (approved V1) |
| Engine baseline | VideoCraft_AI_Pipeline_Technical_Design_V1.md |
| Release | Controlled access for approved individual users |
| Architecture | Next.js modular monolith, durable workflows, isolated rendering, private media |
| Budget | ₹0 additional subscription target; no unauthorized billable usage |
| Next documents | VideoCraft_AI_Database_Design_V1.md and VideoCraft_AI_API_Design_V1.md |

## 1. Purpose, scope and design decisions

The PRD defines **what** VideoCraft AI must do. The Pipeline Technical Design defines **how a video is made**. This System Design defines **how the complete application connects its UI, backend, database, existing video engine, external APIs and infrastructure**, including responsibility, data movement, background execution, privacy and recovery.

This is a design document, not a deployment report. Database collections and endpoint capabilities are outlined here; exact field schemas, index definitions, transactional predicates and API request/response contracts belong to the next two documents. Those documents may refine implementation details but must not override the approved PRD or the architectural invariants here.

### 1.1 Reconciled V1 decisions

| Area | VideoCraft AI design |
|---|---|
| Users | Individual approved-email accounts; no unrestricted registration or shared workspaces |
| Content | English educational, interesting facts, motivational and storytelling motion graphics |
| Duration | 30, 60 or 90 seconds selected by creator; measured duration gate; maximum 90 seconds |
| Experience | Idea → Storyboard → Generate & Review → Publish |
| AI | Gemini, using a server-configured eligible Flash-class model |
| Visuals | Trusted React/Remotion component library and declarative custom vector/animation data; premium stylized animation, not photorealism |
| Narrator | Rohan (male) and Meera (female), both Indian English, subject to current availability and usage rights. Indian English is preferred. Voice replacement requires explicit approval. |
| Preview/export | Interactive Remotion Player prior to expensive final MP4; final file reviewed separately |
| Export | 1080 × 1920, 9:16, 30 FPS, H.264/AAC MP4 with burned-in synchronized captions |
| Publishing | Optional title, caption, hashtags and CTA; one eligible Instagram professional account per owner; publish now or schedule once within seven days |
| Deployment | Vercel web application, MongoDB Atlas, private Cloudflare R2, Inngest, Cloudflare Worker media gateway; Vercel Sandbox candidate for separate rendering compute |
| Scope exclusions | No billing/credits UI, public onboarding, AI image/video generation service, brand-kit editor, full timeline, music library, voice cloning, live trend scraper, other networks, recurring auto-posting or collaboration |

### 1.2 V1 feature implementation

| Additional feature | Implementation | Incremental work/cost |
|---|---|---|
| Multiple categories | One validated input enum and category instructions in planner | Small; no separate renderer or model |
| Duration selector | Target seconds in saved settings, prompt and compiled timeline validation | Small; actual speech determines feasibility |
| Basic manual scene editor | Stable scene IDs, validated edits, version diff and dependency invalidation | Moderate; no model for direct edits; affected speech/render only |
| AI publishing assistant | Optional structured post-copy request using approved video context | Small; one bounded planning request when requested |
| Caption presets | Minimal, bold, highlighted using shared timed caption layer | Small; no AI or TTS call; rerender when exporting changed appearance |
| Simple themes | Clean/light, dark, vibrant using approved layout/color/type tokens | Small; no AI or TTS call; rerender when exporting changed appearance |

All six capabilities are required in V1 and share the existing video engine.

### 1.3 Architectural invariants

1. The authenticated server session determines ownership; event/client owner fields are not authorization.
2. Approved content and render specifications are immutable; jobs consume pinned inputs.
3. User approval is required before limited-resource production, final render, and external publication at their respective boundaries.
4. One active content operation per project in V1; editable drafts remain separate from running inputs.
5. Failed work never destroys an earlier successful export.
6. No generated JavaScript/HTML, arbitrary URLs, executable expressions or untrusted code in ordinary preview/render/server paths.
7. Every media access is owner-authorized or explicitly scoped to a valid render/publish attempt. R2 is private.
8. Scheduling pins an exact approved output, post caption and destination. Later edits never silently change it.
9. Ambiguous publication outcomes are reconciled before retrying; do not promise exactly-once external side effects.
10. Invalid content, exhausted free quota or unverified licensing blocks the affected operation; no silent paid upgrade/provider substitution.

Before production acceptance, verify fresh automatic plans, premium visual quality, duration targets, both eligible voices, revision reuse and budget-compliant hosted rendering. Manually corrected plans are diagnostic fixtures, not a production dependency.

## 2. High-level system architecture

```mermaid
flowchart TB
    U[Creator browser] --> W[Next.js app on Vercel]
    W --> A[Better Auth]
    A --> D[(MongoDB Atlas)]
    W --> D
    W --> P[Provider adapters]
    P --> G[Gemini API]
    P --> E[ElevenLabs API]
    D --> O[Outbox dispatcher]
    O --> I[Inngest workflows]
    I --> W
    W --> R[Render adapter]
    R --> S[Isolated renderer: Vercel Sandbox candidate]
    S --> B[(Private Cloudflare R2)]
    W --> B
    U --> M[Cloudflare Worker media gateway]
    M --> W
    M --> B
    W --> X[Meta Instagram API]
    X --> M
```

Arrows show logical calls, not MongoDB triggers. The outbox is persisted data plus an application dispatcher. Inngest invokes workflow handlers; it does not render frames. The media gateway authorizes access through a narrowly scoped internal endpoint. Only the isolated rendering and media delivery runtime boundaries sit outside the main app's ordinary web process.

**Architecture style: modular monolith.** One repository and one main Next.js application with shared server-side domain modules. Only rendering and media delivery require separate runtime boundaries. No separate Express backend, Redis queue, Kubernetes cluster, vector database or AI microservice.

### 2.1 Technology stack and responsibility

| Layer | Technology | Why / responsibility |
|---|---|---|
| UI | Next.js App Router, React, TypeScript | Pages, editing forms, storyboard, player, dashboard and server routing |
| Backend | Next.js Node.js route handlers / server-only services | Commands, ownership, runtime validation, orchestration and integrations |
| Validation | Zod + semantic validators | Validates runtime AI/API JSON; TypeScript types alone are not validation |
| Auth | Better Auth with MongoDB adapter | Supported password/session functionality, secure admission |
| Metadata | MongoDB Atlas, native Node driver | Projects, drafts, histories, approvals, durable job and publishing state |
| Planning | Gemini API, server-configured eligible Flash model | Brainstorm, narration, visual plans, AI revisions and post copy |
| Voice | ElevenLabs timestamp-enabled speech adapter | Per-scene voice audio and timing; Multilingual v2 is the PRD's initial candidate |
| Engine | Existing React, SVG/vector interpreter, Remotion | Shared trusted rendering, frame-driven animation and Player |
| Timing | Existing TypeScript timeline/caption compiler | Actual timing, cue resolution, captions and frame boundaries |
| Workflow | Inngest | Background stages, waits, bounded safe retries, schedule scanner |
| Render | Local adapter (development); Vercel Sandbox adapter (hosted candidate) | Isolated long-duration media compute, Chromium/FFmpeg dependencies |
| Storage | Cloudflare R2 + S3-compatible server adapter | Immutable private media, JSON artifacts, hashes |
| Delivery | Cloudflare Worker + R2 binding | Scoped/revocable preview, download and Meta ingress; range streaming |
| Hosting | Vercel | Next.js web and short server operations; not an unbounded render host |
| Social | Meta Instagram API | OAuth, professional account verification, media container and publication |

Pin a supported Node.js baseline and compatible React/Next/Remotion versions only after inspecting the existing lockfile. All Remotion packages (including Player) must use matching compatible versions. Retain TypeScript and Zod contracts. Use official SDKs where useful; keep the existing small tested adapters rather than installing redundant libraries. Choose a timezone library or Temporal polyfill only as needed for IANA conversion. Styling is not an infrastructure dependency.

### 2.2 Module boundaries

- **UI:** displays state, submits explicit commands, never reads provider secrets.
- **Domain services:** project/auth/approval/revision/job/publishing logic, ownership, validation and database transactions; no dependency on React or CLI.
- **Repositories:** owner-scoped reads/writes, indexes, compare-and-swap, claims, transactions.
- **Providers:** typed external requests, exact model/voice provenance, timeouts and failure classification.
- **Pipeline:** planning normalization, validated visual resolution, speech fingerprinting, timing, captions, QA; usable from CLI or workflows.
- **Render adapter:** isolated compute start/status/cancel/collect; no general account or provider credentials.
- **Storage/media:** immutable references, scoped grants, hash verification, cleanup.
- **Workflows:** coordinate domain services; durable business state remains in MongoDB, not in an event history alone.

## 3. Dashboard and browser architecture

### 3.1 Route and screen map

| Route (proposed) | Purpose |
|---|---|
| /sign-up | Restricted email/password registration for enabled approved addresses |
| /sign-in | Login, generic safe errors and recovery guidance |
| /dashboard | Private project cards, filters, pagination, recent/saved drafts, create/open/rename/delete/download |
| /projects/new | Create an empty persisted project and redirect to Idea |
| /projects/[id]/idea | Topic, pasted notes/script, optional brainstorm, audience, category, duration, voice sample, theme |
| /projects/[id]/storyboard | Ordered cards, combined narration, visual intent/schematic, estimates, warnings, manual edits, revision chat, approval |
| /projects/[id]/video | Production progress, Remotion Player, caption preset/appearance and scoped scene corrections, approve preview, render, inspect final MP4 |
| /projects/[id]/publish | Selected validated output, optional post-copy assistant, editable fields, account identity, download/publish/schedule |
| /settings | Basic name/email display, voice default, timezone, Instagram connection, sign-out |

Share a project shell and four-step indicator. Avoid separate routes for every internal pipeline stage. The project can hold both a new draft and an older scheduled export. Dashboard filters: All, Drafts, Generating, Ready, Scheduled, Published, Needs attention. Derive filters from independent persisted states rather than one overloaded project flag.

Use real Remotion Player for prepared timeline playback, with the same frame count, visual components, audio and caption inputs as rendering. Storyboard sketches are estimated/synthetic and labeled accordingly. The final encoded MP4 plays in an HTML video player; it is distinct from the interactive composition preview. Both offer accessible pause/seek/volume. Review and download should work on mobile; desktop is the primary editing layout.

### 3.2 Browser versus server state

Browser keeps unsaved editor text, selected scene, player position and temporary UI state. Server keeps saved drafts/settings, messages, immutable versions, approvals, operation IDs, media and publishing status. Refetch on focus and after relevant changes; refresh resumes the existing operation rather than submitting it again.

Start with polling active operations about every 2 seconds while visible, slower (about 10 seconds) when hidden; stop when terminal. Return safe status, stage, completed/total scenes and measured rendering progress when available. No fake percentages and no necessary WebSocket/SSE infrastructure.

Private page/API responses use no-store. Scope any client-side cache and local recovery key to authenticated user/project; purge on sign-out/account switching. Never cache one user's private content for another, including in service workers or shared CDN caches.

### 3.3 Autosave, editing and conflicts

- Persist topic, script/notes, settings, storyboard changes and chat. Debounce text writes approximately one second.
- Draft has monotonic revision. Save includes expected revision; atomic compare-and-swap advances it.
- Conflict returns 409; keep unsaved text and let creator reload/compare/reapply. No silent last-write-wins.
- Await a successful save before approval, initiating work, navigating or confirming a schedule. Show Saving/Saved/Unsaved/Save failed.
- AI operation snapshots source revision. If creator edits in the meantime, attach generated candidate to its source; do not overwrite newer text automatically.
- Optional local recovery is scoped to the same authenticated account, not server persistence. Never store tokens or provider keys there.
- Personal preference changes affect new projects, not already frozen versions.

## 4. Authentication, accounts and authorization

Use Better Auth email/password and its supported MongoDB adapter/session APIs. Allow signup only for enabled approved email addresses, with supported email verification or operator-verified admission. No public signup, custom authentication system or administrator dashboard.

Use secure HttpOnly cookies, TLS, appropriate SameSite/trusted origins, session expiration and origin/CSRF protection for mutations. Use supported password hashing and reset facilities; operator-assisted recovery is sufficient. Do not log passwords or temporary credentials. Recheck approved access at commands and background job startup.

One private personal workspace per user (owner ID serves as its identity); no separate team membership layer. All domain repositories require owner context, verify parent/project relations and return 404 for unavailable or cross-owner IDs. Never infer authorization from a guessed asset ID, object key, browser field or Inngest event.

Workers load persisted job/intent by ID, then derive the owner; check job state and project access before effects. Service endpoints verify Inngest signatures or authenticated gateway identity. Sign-out/session expiry does not cancel an accepted job, but viewing private results requires sign-in again. Disabling approved access stops new work, cancels queued generation and pauses unclaimed publication; reconcile external actions already submitted.

## 5. Data architecture and consistency

MongoDB is the durable business source of truth; R2 stores media and large artifacts, not auth or business state. Use native driver with typed repositories, Zod contracts and transactions for multi-record invariants. Verify actual database transaction support during setup. Never perform external API calls inside a DB transaction. Use opaque application-owned IDs, UTC dates, schema versions and timestamps; avoid unbounded arrays for chat/history and binaries inside documents.

### 5.1 Logical collections (detailed database design follows)

| Collection / record | Purpose and essential references |
|---|---|
| Auth-managed records | Better Auth users, sessions, accounts, verification records |
| internalAccess | Normalized approved email, enabled flag, user reference |
| preferences | Owner, name/profile as appropriate, voice default, timezone |
| projects | Owner, title, current draft/selected storyboard, active operation, latest ready/selected video, deletion state |
| drafts | Owner/project, revision, topic/notes/script, category, duration, audience, voice, theme, caption preset, editable plan |
| messages | Owner/project/conversation, sequence, bounded message content, source revision/version, operation reference |
| storyboards | Immutable resolved plan, parent ID, content hash, source draft revision, provider/config provenance, warnings |
| approvals | Owner/project, kind (story/preview/final), exact subject ID/hash, actor/time, inherited approval if justified |
| videos | Storyboard/approval, parent video, spec/timeline/asset references, resolved settings, hashes, state, machine QA, renderer build |
| jobs | Type, immutable input snapshot, project slot, stage/state, progress, attempt/deadline/cancellation/error |
| stageAttempts | Stage fingerprint, attempt ID, lease/fencing token, provider submission state, artifact refs |
| renderAttempts | Job/video, runtime and command identity, build, slot/lease, deadline, result manifest |
| assets | Owner/project/version, kind, private object key, SHA-256, bytes, content type, duration/provenance, lifecycle state |
| commands | Owner/scope/idempotency key, request hash, original result identity |
| outbox | Stable event ID, aggregate reference, dispatch state, availability, lease and attempts |
| postCopy (logical record) | Editable title/caption/hashtags/CTA tied to approved video/context hash; use a bounded subrecord where practical, not a mandatory separate collection |
| instagramConnections | Owner, account ID/identity/type, encrypted token and key version, scopes, expiry, token revision, destination epoch |
| oauthStates | One-use state hash, initiating user/session, expiry, return context |
| publishIntents | Exact approved version/asset hash/account/epoch/caption, payload revision/hash, UTC time/timezone/local offset, state, claim |
| publishAttempts | Intent, attempt identity, container ID, submission marker, provider result IDs, reconciliation state |
| mediaGrants | Token hash, owner/asset, purpose, relevant job/intent, expiry/revocation |
| diagnosticEvents | Correlation ID, safe operation/stage metadata, timestamp, timing/failure category |

Use jobs/messages and version lineage for revisions. Store bounded post-copy data with its approved video where practical; frozen publishing payloads remain separate. Large timeline/alignment artifacts belong in R2. Exact schemas and indexes are defined in the Database Design.

### 5.2 Required consistency and index objectives

The database design must specify exact keys, types, indexes and partial filters. At minimum:

- Unique normalized approved email; unique preferences and draft per owner/project.
- Owner/deletion/update-time indexed project listing and stable cursor; ordered messages by conversation/sequence; storyboard/video history by owner/project/time.
- Unique approval binding per kind/subject/hash; unique active operation slot per project (partial unique constraint), terminal jobs clear slot atomically.
- Unique command idempotency key per owner/scope; unique outbox event ID; indexed pending dispatch and leases.
- Unique stage/render attempt identity and indexed stale attempts; bounded global/owner render slots with leases rather than unbounded simultaneous sandboxes.
- Unique generated object key and same-owner/project artifact fingerprint lookup.
- Unique active Instagram connection per owner and destination. Define disconnected/reconciliation exceptions without permitting duplicate active authorization.
- Unique one-use OAuth state and media grant token hashes; expiry checks in application even if TTL cleanup is delayed.
- Indexed due publish intents by state/time, history per owner/project, unique unresolved intent for same owner/video/destination/payload, indexed unknown attempts waiting reconciliation.
- No TTL on approved content or unresolved publication attempts. Verify relationship and ownership in service layer even when using opaque IDs.

Transactions freeze input/approval, acquire operation slot, create job and outbox atomically. Use conditional updates for revision conflicts, cancellation, claims, fencing and terminal transitions. Never assume MongoDB has checked an external provider effect.

## 6. Content contracts, AI planning and versioning

Preserve compatible local v1 contracts and migration tests. Add a versioned application envelope around validated plans; introduce a new schema version only where genuinely necessary, with explicit migration/provenance. Local fixtures remain developer-owned evidence; never automatically import them into every account or call a synthetic preview a live result.

### 6.1 Core objects

| Contract | Contents |
|---|---|
| InputConfig | Topic, notes or script, optional audience, category, targetSeconds, voicePreset, theme, captionPreset |
| StoryboardPlan | Title/objective, ordered scenes, source references/warnings, stable IDs, validated input/settings, parent version and provider provenance |
| Scene | Purpose, narration blocks, estimated seconds, pronunciation mapping, visual mode & validated props/objects, motion events/presets with exact phrase and occurrence |
| Approval | Actor/time, version/subject ID, canonical hash, approval kind |
| SpeechArtifact | Approved spoken input, normalization mapping, resolved provider/model/voice/settings, audio hash, actual duration, alignment |
| CompiledTimeline | FPS/dimensions, total frames, contiguous scenes, audio refs, word intervals, caption cues, visual event frames, compiler/registry/font versions |
| RenderSpec | Frozen timeline and referenced assets, layout/theme/caption settings, dependency/build fingerprint |
| RenderArtifact | MP4 hash, size, profile, duration, QA manifest and R2 reference |
| PublishPayload | Exact final approval/asset hash, account/epoch, reviewed post caption, schedule metadata |

IDs for domain ownership, version and approval are application-generated. Scene/object/block IDs must be stable and validated for uniqueness and references. Use stable canonical JSON and SHA-256 (array order meaningful, object key order not). Pin canonicalization/schema versions. Retain the full reviewed plan hash; create separate story/semantic and render spec hashes for deliberate reuse. Preview approval binds the exact render spec; final video approval binds both spec and actual encoded asset hash.

### 6.2 AI context and planning strategy

Browser sends saved project input and operation intent, not secrets. Server loads only relevant same-owner recent messages, bounded summary, selected settings, source notes, exact target/scene when revising, and a concise supported component catalog. Gemini is not assumed to remember old requests. Brainstorm returns normally 3–5 ideas with hook/angle/takeaway. Selecting an idea updates the saved input; it does not create voice or render jobs.

Planning requests include category-specific storytelling guidance:
- Educational: explain mechanisms with accurate visual relationships.
- Interesting facts: distinguish sourced or supplied data from illustrative examples.
- Motivational: use expressive typography and meaningful visual metaphors.
- Storytelling: coherent beginning, development and ending with stylized scenes.

All share one scene contract and renderer. Duration choice guides word/scene budget; it is not final media time. Pasted scripts retain intended meaning; show any adaptation for approval. Validate topic/context <= 2,000 characters and notes/script <= 20,000 as initial PRD limits. Reject empty/unsupported requests before spending quota. No claimed live trends or invented citations; accept creator-provided current evidence.

Use compact Gemini structured output schemas, representative examples and strict local Zod/semantic validation. Normalize only unambiguous syntactic differences with a report; never silently change meaning, narration or geometry. Keep raw responses only when needed for restricted debugging, not routine logging.

Default approach: one storyboard request with compact component/visual intent; if a particular concept is unsupported, allow a bounded scene-specific visual correction or one schema repair within the operation's budget. Do not make every scene a new API call by default. Test quality using saved fixtures and a small approved live sample set. If still invalid, mark Needs input with a clear reason; creator may refine/approve a simpler truthful illustration. No manual developer fixing every real user response.

Gemini is the sole production planner. Use the existing adapter and record the actual configured model per operation. No automatic provider fallback or unauthorized paid model.

### 6.3 Hybrid visual engine

**Reusable components:** AnimatedTitle/Hook, LabeledDiagram, ProcessFlow, Comparison, Timeline, Chart/Counter, StepSequence and Summary/Takeaway; reuse existing semantic illustrations, primitives, portrait layouts, easing, motion presets and transitions.

**Custom declarative graphics:** Reuse the existing bounded vector interpreter for topic-specific shapes, groups, paths and motion instructions. Gemini supplies validated data, not executable code. Trusted rendering owns spacing, typography, easing and caption-safe regions. Extend the registry only when needed for supported topics.


Registry entry responsibilities: stable name/version, props schema, semantic reference checks, supported motion targets, layout bounds and trusted renderer. Existing semantic asset IDs are catalogued with meaning, compatible layout/operations and examples. If no match, use declarative visuals or reviewed accurate schematic; never map headphones to a person or sound to photons merely to satisfy a component ID.

Validate finite geometry, allowed path grammar, hierarchy, cue references and existing complexity limits (initially up to 12 scenes, 60 objects and 120 events per scene, 4,000-character paths and group depth 4). Reject unsupported data; use trusted fonts/assets and no scripts, external URLs or arbitrary markup. Evaluate actual playback for relevance and quality.

### 6.4 Narration, alignment, timeline and captions

Before speech: approved resolved visual plan, selected eligible voice, verified quota/right constraints and exact narration. Generate per scene with same resolved provider/model/voice/settings. Save original/display text, spoken normalization and explicit span mapping, audio and actual decoded duration plus alignment. Pronunciation corrections for acronyms, numbers, units, names and formulas belong to spoken mapping; caption display can differ without changing meaning.

Validate audio decoding, nonempty content, timestamp array consistency, monotonic times, duration bounds and complete mapping. Do not fabricate missing timestamps or use untested alignment fallbacks. Map each exact narration phrase/occurrence to actual word/character timing and bounded intentional offsets. Compiler uses decoded speech duration, creates contiguous end-exclusive scene intervals, floor starts/ceil ends with checked rounding. Short natural holds (initially 0–500ms per scene, up to 1s final) are possible; no filler, truncation or aggressive speedup.

| Selected target | Initial acceptance band | Frames at 30 FPS |
|---|---|---|
| 30 sec | 27–30 sec | 810–900 |
| 60 sec | 54–60 sec | 1620–1800 |
| 90 sec | 81–90 sec | 2430–2700 |

If Gemini estimated a scene at 7s but speech measures 8.2s, the compiler uses 8.2s plus approved hold and shifts all later offsets. Validate the entire duration including transitions; if outside band, request approved narration or target adjustment. The observed 25.17s local result is technical evidence, not a production exception. Hard maximum 90s.

Caption engine groups timed words into readable phrases, generally at most two lines. Minimal and bold use phrase timing; highlighted uses valid word intervals. Caption corrections bind source spans and speech fingerprint, not raw global frame numbers; invalidate affected overrides after semantic speech change. Clean/light, dark and vibrant themes map to tested renderer tokens. Changing themes/presets requires no model or speech call. Check contrast, actual font measurements, phone-size safe zones, label collisions, cue boundaries and end scene; sample approximately 200ms alignment target and listen/review.

### 6.5 Revision and invalidation matrix

| Change | Reuse | Required new work/approval |
|---|---|---|
| Manual label size, layout, compatible styling | Speech/alignment, unchanged visuals | Validate diff; inherit story approval only if semantics unchanged, new preview/render/final approval |
| Theme or caption preset | Speech, timing and semantic graphics | New visual/caption layout/spec; preview/render/final approval |
| Caption-only spelling (same spoken meaning) | Speech/alignment | Display span override, new spec/render approval |
| Narration, facts or pronunciation | Unchanged scene speech/visuals | New story review, affected speech, global timing/captions, preview/render |
| Voice | Approved story/compatible visual data | Explicit new voice configuration, all speech/timing, preview and final approval |
| Reorder or delete | Compatible retained scenes | New story approval, rebuild global offsets/captions/render |
| AI-scoped revision | Unaffected compatible artifacts | Candidate/diff and validation; same invalidation rules as manual changes |
| Restore previous version | Immutable history | Choose previous output or derive new editable draft, never rewrite history |
| Post copy or reschedule | Approved MP4 | Update unclaimed intent revision only; no rendering or TTS |

AI classification is advisory: structural and semantic diff checks enforce scope. A change to facts, diagram relationships, chart values or narration cannot be labeled appearance-only to bypass approval. Ambiguous requests ask a focused clarification. Preserve last successful video and any existing pinned scheduled version.

## 7. API and command architecture (overview)

All user-domain requests require session and enabled access, except restricted auth entry routes and verified callbacks. Validate path/query/body with Zod; do not allow arbitrary fields. Shared domain services serve routes and workflows. Initial async response is 202 with job/resource identity and state; browser polls existing record. Mutating expensive commands require idempotency key, scoped to owner + command; same key and same payload returns prior result, conflicting payload returns 409. Autosave and schedule edits carry expected revision. Return sanitized error code, message, correlation ID, retryable flag and optional field errors.

Proposed endpoint families, to be finalized in the API document:

| Family | Methods/capabilities |
|---|---|
| Auth, profile/preferences, voices | Restricted register/sign-in/out/session/recovery, read/update preferences, list supported verified voice presets and samples |
| Projects | GET/POST /api/projects; GET/PATCH/DELETE /api/projects/:id |
| Drafts and history | Read/save draft with revision; paginated conversation/messages, storyboard/video versions, restore/select |
| Brainstorm | POST project brainstorm; explicit idea selection and saved context |
| Storyboard | POST project storyboards, inspect candidate, apply/discard, approve exact resolved version |
| Revisions | Manual scene patch/reorder/delete and scoped AI requests; target stable version and scene |
| Prepare preview | POST project video preparation/generation, pinned story approval; build speech/timeline, return durable job |
| Preview and export | Read prepared spec and scoped audio; approve preview exact spec; POST final-render job; read final QA/version; approve exact encoded output |
| Captions/themes | Validated preference/display/style changes, create new spec and appropriate invalidation |
| Operations | GET /api/jobs/:id; cancel/retry safe stage with immutable inputs |
| Assets | Authorize scoped preview/download; no raw bucket listing or arbitrary key input |
| Post-copy | Generate/edit/save title, caption, hashtags and CTA based on approved video |
| Instagram | Start OAuth, verified callback, read connection/health, disconnect/reconnect |
| Publish intents | Create now/scheduled; GET/status/history; conditional revise/reschedule/cancel; safe retry only after definitive failure |
| Service routes | Signed /api/inngest; internal gateway authorization; optional scoped render-attempt callback |

Use 401 for missing session, 404 for non-owned/unavailable records, 409 for stale revision/active operation/conflict, 422 for invalid content/prerequisite, 429 for operational quota/rate limit, 503 for temporary service unavailability. No raw provider stack traces or secrets. Paginate lists initially 20, max 50; actual endpoint names, payload schemas, status contracts and examples are next-document work.

## 8. Durable execution and end-to-end workflow

### 8.1 User approval and operation sequence

```mermaid
sequenceDiagram
    participant C as Creator
    participant A as Next.js API
    participant D as MongoDB
    participant I as Inngest
    participant AI as Gemini / ElevenLabs
    participant R as Renderer
    participant B as R2
    C->>A: Save idea and request plan
    A->>D: Snapshot revision, create job + outbox
    I->>A: Execute planning job
    A->>AI: Generate structured plan
    A->>D: Save validated candidate
    C->>A: Approve storyboard and prepare preview
    A->>D: Freeze story, approval, prep job + outbox
    I->>A: Run preparation stages
    A->>AI: Speech for uncached approved scenes
    A->>B: Save audio, alignment, timeline
    A->>D: Commit preview-ready spec
    C->>A: Load spec and authorized audio
    C->>C: Review interactive Remotion Player
    C->>A: Approve preview and request final render
    A->>D: Freeze render job + outbox
    I->>A: Execute render workflow
    A->>R: Start isolated attempt
    R->>B: Upload validated MP4 + result manifest
    A->>D: Verify and commit ready-for-review
    C->>A: Review exact MP4 and approve final
    C->>A: Download or separately confirm publication
```

Use three primary actions: **Approve & Prepare Preview**, **Render Final Video** (explicitly approves the current preview spec), and **Publish / Schedule** (explicitly confirms the reviewed final MP4 and exact destination/payload). Keep final asset approval as a distinct persisted record, which may be recorded with explicit final review and publication confirmation in one transaction. Download remains available for validated permitted output without Instagram. No preview, brainstorm or story approval authorizes publication.

### 8.2 Job stages and durable checkpoints

| Operation/stage | Durable result | Gate/recovery |
|---|---|---|
| Brainstorm / plan / AI revise | Validated response/candidate source revision | Bound request/repair, no production side effects |
| Resolve visual content | Safe supported props / vectors, semantic cue checks | Reviewed before speech |
| Approve story and prepare | Frozen plan, hash, voice/model config, prep job | Reject stale revision, unavailable voice or insufficient allowed budget |
| Speech | Per-scene audio/alignment/hash and request record | Verify cache, only synthesize affected scenes |
| Compile | Measured timeline, captions and render spec | Deterministic rebuild; reject duration/alignment failure |
| Preview ready | Frozen composition/assets and preview state | User review, no automatic MP4 render |
| Approve preview and render | Exact approved spec, independent render job | Reuse prepared artifacts, no Gemini/TTS from renderer |
| Validate/store | Encoded media, QA and immutable checksum refs | Reject partial/corrupt/invalid output |
| Final review | Ready video and latest-ready pointer | Final approval pins output; old success retained |
| Post copy | Editable structured suggestions | No external publication |
| Publish | Frozen intent, attempt/container/result | Separate explicit confirmation and reconciliation |

One active content pipeline per project (including brainstorm/revision/post-copy jobs) prevents out-of-order context and conflicting expensive actions; allow draft edits and independent publishing of a previously approved output. Preparation releases active slot when preview is ready; waiting for human approval does not waste a running render worker. Final render acquires slot after revalidating approved spec. Editing a new draft never changes a running pinned job.

### 8.3 Dispatch, leases and recovery

Accept command in a transaction: validate owner/revision/approval, persist snapshot, create operation/attempt identity, claim active slot, write stable outbox event. Dispatch after commit; periodic outbox scanner retries unsent events and recovers accepted operations with no observed execution. No unawaited background promise after an HTTP response. Duplicate deliveries are normal; worker checks persisted job/claim before effects.

Inngest checkpoints completed steps; pass identifiers instead of large binary payloads. Database is authoritative for active slot and attempts even if event deduplication expires. For external stages, create attempt and claim with lease; heartbeat while active, increment fencing token on takeover. Only the current token can commit completion or release slot. Expiry means investigate, not assume remote request failed.

Before Gemini/ElevenLabs POST persist request-started record and estimated budget. Persist successful result/artifacts on receipt; use deterministic attempt keys to recover verified uploads after crashes. If no response was saved and outcome is ambiguous, do not blindly repeat a potentially consumed request. Inspect attempt/quota and require an explicit permitted retry when needed. Known transient rejection (such as a definite high-demand 503) may be retried within configured finite budget only. Invalid key, unsupported model/voice, policy restriction and confirmed exhausted quota stop immediately. Keep one schema repair maximum per planning operation initially. Framework/SDK retry policy must respect this logic.

Cancellation sets cancel_requested and prevents starting subsequent stages. Check before final writes; stop render compute where possible. In-flight requests may consume quota or finish; retain safe checkpoints but prevent cancelled/late outcomes from replacing active output. Outbox/recovery scan works in bounded indexed batches. All releases are conditional on matching operation/attempt.

### 8.4 Starting operational defaults (provisional, not provider quotas)

| Control | Starting setting |
|---|---|
| Content operations | 1 active per project; 2 executing stages per owner |
| Speech | Sequential per video, initially 2 concurrent speech calls globally |
| Hosted renders | Start with 1 globally; test 2 only if free-budget gate passes, <=1 per owner |
| Planning deadline | Configurable up to 300 seconds as in local experiment; actual runtime must support it, otherwise use isolated worker |
| Speech request deadline | Initially 120 seconds subject to actual runtime/provider behavior |
| Safe transient retries | At most 2 with jitter/Retry-After and remaining authorized budget; ambiguous outcomes not automatic |
| Lease/heartbeat | 90s lease, renew around 30s, fence on takeover; tune against actual runtime |
| Render/pipeline deadline | Provisional 15min render, 30min active pipeline; no running deadline while waiting for review |
| Outbox/recovery/due scan | About once per minute, indexed bounded batches |
| User rate safeguards | Conservative configurable limits (e.g. 10 planning commands/minute as abuse ceiling, actual free usage caps stricter) |

Application settings are adjustable after experiments. None imply provider quota or free capacity. Inngest executing-step concurrency is not enough to limit live sandboxes while workflows wait; enforce leased render slots covering entire compute lifetime.

## 9. Hosted rendering lifecycle

Use an isolated render adapter and benchmark Vercel Sandbox as the hosted candidate. Local rendering remains a development tool; it does not prove hosted runtime or free-budget feasibility.

### 9.1 Adapter boundary and execution

Define a small shared interface: start(input), status(attempt), cancel(attempt), collect(attempt). LocalRenderAdapter serves development; VercelSandboxRenderAdapter implements the hosted candidate. Preserve Remotion composition and timing code as common library. The normal web server never waits synchronously for an entire MP4.

1. Verify prepared preview approval/spec hash and allocate attempt + render slot transactionally.
2. Start trusted isolated runtime with pinned Node/Chromium/Remotion/media tools, font versions, component/compiler build and attempt tag. Persist compute identity and command ID immediately; use attempt-specific status/output paths.
3. Transfer exact validated timeline and input asset references through scoped short-lived storage grants. Renderer verifies asset hashes. Do not send MongoDB, Gemini, ElevenLabs, Meta, session secrets or bucket-wide credentials into renderer. Restrict network to required storage/control endpoints where supported.
4. Render H.264/AAC portrait MP4 with the same composition inputs as Player; report measured progress and create QA manifest/checksum. No provider requests while rendering, no arbitrary code execution.
5. Upload output to unique attempt-specific private R2 path before ephemeral compute is destroyed.
6. Inngest uses short status steps and bounded waits. Supervisor independently verifies result identity, build, input hash, artifact integrity/profile and current fencing token. Commit Ready for review atomically only after successful validation and storage.
7. Terminate sandbox and release slot; sweeper handles abandoned or expired compute and orphan temporary artifacts.

If create/start response is lost, recover known sandbox by ID/tag when supported; if not, respect bounded expiry before replacing compute. Never assume a failed launch response means no sandbox exists. Fencing and unique result keys prevent a late attempt from winning. Callback, if used, needs attempt-scoped authentication plus DB verification; callback alone does not authorize Ready.

### 9.2 Preview, export and machine QA

Preview preparation produces a saved timeline and authorized audio references. Remotion Player evaluates frame-driven trusted components in the browser; no full MP4 yet. Resolve media permissions for a spec without letting browser edits replace the approved spec. A style/revision change creates a new validated preview.

Final render consumes identical spec, timeline, dimensions/FPS and pinned registry/font versions. Validate actual media streams, decoding, nonempty audio, duration band/hard cap, H.264/AAC, 1080 × 1920, 30 FPS, expected frame count and final ending; probe output rather than trusting file extension. Check clipping/caption layout and sampled cue timing, preserve QA and representative thumbnails. Human final review verifies visual meaning, aesthetic quality, motion, intelligibility and captions; machine QA alone does not guarantee a premium output.

### 9.3 Hosted benchmark gate

Run representative 30/60/90-second compositions on actual candidate infrastructure, within authorized free limits. Include custom vector and semantic component scenes, captions/audio, both fixed voices once eligible. Measure startup, download/prepare, render/upload, peak memory/CPU, file size, resource consumption, failure rates and playback. Validate Linux font/codec parity, stage interruption, reconnect/reattach, rendering timeout and cleanup. Start one render; test simultaneous renders only when budget and platform allow.

The PRD's first-preview aim of about five minutes is provisional. Measure interactive preview readiness separately from final export. If Sandbox cannot meet technical, cost, licensing or runtime gate, stop hosted rendering and report evidence; any alternate hosted adapter (e.g. dedicated container or Remotion Lambda) requires explicit owner decision and verified cost. Do not turn the local laptop into an undocumented production host or provision a paid service automatically.

## 10. Private storage, media delivery and deletion

Use environment-separated private R2 buckets with application-generated object keys, e.g.:

```text
owners/{ownerId}/projects/{projectId}/versions/{versionId}/attempts/{attemptId}/{assetId}.{ext}
```

All IDs/paths are validated; never accept arbitrary storage keys or user-supplied URLs. Use staging → ready → deleting → deleted lifecycle. Verify uploaded size/type/hash and referenced manifest before DB publishes asset readiness. Store SHA-256 explicitly, not an assumed ETag content hash. Recover upload-success/DB-failure artifacts by verified attempt identity or remove orphan staging objects.

### 10.1 Media access architecture

Use a Cloudflare Worker gateway with a private R2 binding for range playback and revocable access without streaming entire MP4s through Next.js. It serves:
- authorized preview speech/audio, thumbnails and final MP4 playback;
- authorized download of the validated output;
- a dedicated scoped Meta ingestion URL for an active publish intent.

Flow: authenticated user requests an asset for a specific permitted purpose → backend checks owner/project/deletion/asset state and issues a high-entropy short-lived bearer grant → only token hash stored with asset/purpose/expiry/revocation → gateway checks every GET/HEAD/Range via narrowly authenticated internal authorization route → streams exact private R2 object. It cannot create jobs, authorize publishing or browse arbitrary keys.

Initial grant lifetime about 10 minutes for browser playback/download; refresh after expiry/re-auth while preserving player position. Support correct content type/length, byte-range 206 and invalid-range 416, download disposition and exact allowed origins. No public caching or caching of authorization decisions. Use no-store and redact grant URLs/tokens from logs. CORS alone is not security.

Use tightly scoped R2 presigned transfers for isolated render inputs/output. They expire, but cannot instantly revoke an already issued URL through a project tombstone; keep lifetime short and scope exact keys/methods. Ordinary user/Meta delivery uses gateway grants to support revocation. Revocation stops subsequent requests; already downloaded bytes or in-flight stream cannot be recalled.

Create a dedicated Meta ingestion grant near execution, scoped to the frozen intent and asset. Verify provider processing requirements and use the shortest workable lifetime (up to 24 hours is an initial candidate). Revoke after resolution or safe cancellation.

### 10.2 Reuse and cleanup

Reuse speech within same owner/project only when exact normalized text, pronunciation mapping, provider, resolved voice, model, settings and normalization version match; verify artifact hash and alignment. Reuse compatible visual/timeline/render checkpoints only with all relevant content, compiler, component, font and build dependencies pinned. Preserve earlier successful media rather than assume AI regeneration identical. No cross-user cache or public asset pool for private content.

Project deletion transaction sets tombstone, removes private access, revokes grants, requests job cancellation, cancels unclaimed intents; reconciliation continues for already submitted external actions. Idempotent cleanup removes unreferenced owned assets after checking active writers and reference graph. Keep required assets for active jobs, selected/approved retained versions or unresolved schedules. A late result cannot resurrect deleted project. Deletion does not delete an already-published Instagram post. No dedicated backup/restore system or recycle bin. Complete database loss is outside V1 recovery guarantee.

## 11. State machines and user-visible progress

Keep content editing, execution, output, account and publishing state independent. A project can contain a draft, preparation job and previously scheduled approved video simultaneously.

| Entity | State transitions (conceptual, exact enums in DB/API design) |
|---|---|
| Draft / storyboard | Draft → Planning → Review ready → Approved; failures/needs input; later versions supersede selection, not approved bytes |
| Content job | Queued → Running → Succeeded / Failed / Needs input; Running → Cancel requested → Cancelled |
| Video version | Preparing → Preview ready → Rendering → Validating → Ready for review → Approved; failure/cancellation paths preserve last successful file |
| Media | Staging → Ready → Deleting → Deleted |
| Connection | Disconnected → Connected; Expiring / Reauthorization required / Disconnected |
| Publish intent | Scheduled or Queued → Claimed/Preparing → Processing → Submitting → Published; alternate Paused auth, Failed safe, Needs attention, Outcome unknown, Cancelled |

Preview-ready is not a downloadable final file. Ready for review does not imply final publishing approval. Unknown submission outcome cannot be reset by ordinary retry; only reconciliation can confirm Published or definitive safe failure. Published history remains even if external post disappears. Dashboard badges derived from records, not a single project.status field. Show actionable next steps and actual stages (preparing visuals, generating voice, synchronizing, preview ready, rendering, validating).

## 12. Instagram publishing and one-time scheduling

Instagram is part of locked V1. It remains a separately gated capability so a blocked Meta setup does not prevent idea-to-download development. No public social API access is assumed from controlled app access.

### 12.1 AI publishing assistant

Only when requested, load approved final video context (title, category, audience, narration, relevant facts) and generate one structured result: suggested display title, Instagram caption, hashtags and call to action. Use Gemini and validate lengths/types. Persist editable copy associated with the video/context hash; reuse valid unchanged suggestion; explicit regenerate only. No AI call when editing/copying text manually.

These are social post fields, not timed on-video captions. Compose the exact outgoing caption from the reviewed text, chosen hashtags and CTA; proposed title may remain a user-facing suggestion unless intentionally included in supported Meta fields. Do not invent a platform title field; verify current API before mapping. No guaranteed engagement, trending tags or live research unless actually verified. Publishing assistant does not initiate posting or rendering.

### 12.2 Account connection and authorization

Use official Meta Instagram Login for eligible Creator/Business accounts. Verify the Graph version, permissions (initial candidates instagram_business_basic and instagram_business_content_publish), app review, account eligibility, token refresh and redirect URL at integration time. Do not mix login families or collect passwords.

Connect: generate random one-use OAuth state, store its hash with owner/session/return context and short expiry (initially 10 min), redirect to allowlisted authorization origin. Callback must verify same initiating authenticated session, state unused and unexpired, redirect binding, server-side code exchange and eligible provider identity/scopes. Consume state atomically. Cancelled/denied/expired session restarts safely and preserves project.

Store encrypted access token with authenticated encryption (AES-256-GCM candidate, unique nonce, key version and associated owner/connection IDs); encryption key separate from database. Never return token to browser. Show username/account type/health. Enforce one connection per user and no destination shared among active owners. Conflict is generic. Refresh/revoke according to verified provider rules with token-revision CAS lock.

Disconnect prevents new submissions, pauses pending schedules, revokes unnecessary grants. If publication already submitted, retain only narrowly scoped encrypted reconciliation credentials/identifiers until resolution/expiry, then erase. Reconnecting same account can renew credentials, but do not immediately post overdue intents. Different account increments destination epoch; pending intents must be reviewed and explicitly re-approved for replacement.

### 12.3 Frozen publishing intent and delivery sequence

```mermaid
sequenceDiagram
    participant C as Creator
    participant A as API
    participant D as MongoDB
    participant I as Inngest
    participant M as Meta
    participant W as Media gateway
    C->>A: Confirm exact approved MP4, account, caption, time
    A->>D: Freeze intent + payload hash + outbox if due
    A-->>C: Intent ID / status
    I->>D: Claim eligible immediate or due intent
    I->>A: Recheck access/approval/account/rights/media
    A->>D: Create scoped ingestion grant
    A->>M: Create media container
    M->>W: Fetch exact private asset via scoped grant
    M-->>A: Container identity/status
    A->>D: Save container ID
    I->>A: Bounded processing status checks
    A->>D: Persist submission-started barrier
    A->>M: Publish ready container
    M-->>A: Confirmed result or ambiguous response
    A->>D: Record Published or Outcome unknown
    C->>A: Poll intent status
```

Confirmation must show final approved output/version, actual account identity, exact caption and planned time. Freeze video ID, approval and asset hash, destination ID/epoch, approved caption, schedule metadata and payload hash. Internal unique unresolved intent and idempotency prevent duplicate submission from double clicks/lost HTTP response. Intentional repost after confirmed success needs new explicit confirmation.

Worker atomically claims pending/due intent; same state and revision predicates used by cancel/reschedule. Recheck enabled access, ownership, project tombstone, final approval/hash, asset readiness, destination epoch, token scope/health, rights/attribution and current format/size/quota constraints. Generate dedicated ingestion grant. Create Meta container and persist container ID before publication. Poll processing in bounded steps; only publish ready container. Persist durable submission_started record before media_publish request.

On confirmed success save provider media ID, confirmation time and permalink when available. If known safe pre-submission rejection, display actionable retry/correction. If timeout, process crash or uncertain response at/after submission, retain Outcome unknown and reconcile provider status by persisted IDs and authoritative result evidence. Do not infer success from matching caption/time alone. If confirmed but permalink unavailable, show Published with link unavailable. If inconclusive, keep Needs attention and block new publish attempt until resolved. Operator diagnostic reconciliation can record verified evidence; no arbitrary admin override to repost. Internal DB and external Meta cannot share transaction, so no exactly-once guarantee.

Lost container-create response can leave unused prepared containers; do not publish without saved identity and submission barrier. Do not bypass provider limits or assume universal container lifetimes. No automatic repost if a user deletes published media.

### 12.4 One-time scheduling

Use timezone preference → browser timezone → Asia/Kolkata fallback. Capture local date/time, IANA timezone, selected UTC offset and UTC instant. Detect invalid/ambiguous local times during timezone transitions rather than shift silently. Require 5-minute lead time, maximum seven days ahead as approved PRD. Revalidate on server at confirmation/reschedule.

Use a minute-based Inngest due-intent scanner: query indexed eligible due intents, atomically claim and invoke the same worker as Publish now. No sleeping function per schedule. Start time depends on scan cadence, queue and platform processing; the browser need not remain open.

Before claim, owner may cancel, reschedule or explicitly replace caption/video/destination with newly reviewed payload revision. Changes to ordinary project or selected video do not change scheduled intent. After claim, explain processing started; cancel is best effort and cannot promise rollback of external submission.

Initial 15-minute late/retry window from scheduled instant; check immediately before publication. If no submission occurred and window expired, mark Needs attention, ask for new time. If already submitted, reconcile beyond window but never issue a new blind submission. Expired/revoked account, media deletion, rights failure or service outage pause/block; no surprise overdue post when access returns.

## 13. Failure handling and recovery matrix

| Failure/race | Required response |
|---|---|
| Empty input / unsupported scope | Reject before API use; offer focused supported idea |
| Invalid/complex AI JSON | Compact schema and strict local validation, one bounded correction then review |
| Semantically wrong illustration | Reject or present truthful simpler candidate; no irrelevant substitutions |
| Model HTTP 503 / exhausted quota | Classify known failure, bounded permitted retry or stop; no paid fallback |
| Missing/unavailable voice | Explain and block selection; no silent accent change |
| Ambiguous speech/planner timeout | Inspect journal/verified artifacts and quota; explicit retry for unknown result |
| Invalid alignment/corrupt audio | Do not fabricate timing; needs input or safe retry |
| Duration outside band | Return for approved content/target adjustment, not Ready |
| Captions/labels overlap | Reflow or reviewed shorter text; validate before export |
| Double click / lost HTTP response | Same idempotent operation ID; conflict if changed payload |
| Commit succeeds but event send fails | Recover persisted outbox and dispatch |
| Duplicate worker delivery | Persisted claims/stage attempt identities prevent uncontrolled effects |
| Two tabs save | 409, preserve local edits |
| Draft changes during planning | Save candidate against source revision; do not overwrite newer draft |
| New draft during generation/render | Running approval/input immutable |
| Browser closes or session expires | Server continues; reauth and refetch status |
| Account disabled | Block new work; cancel/pause pending work; reconcile submitted side effects |
| Missing/corrupt R2 artifact | Fail integrity; regenerate new reviewable version, pause dependent publication |
| Render crash / timeout | Reattach or fenced retry using cached voice/timeline; stop abandoned compute |
| Old lease owner finishes late | Reject stale fencing token; clean orphan output |
| Upload succeeds, DB commit fails | Recover verified attempt key/checksum or cleanup |
| Cancel races completion | Conditional transition; preserve earlier valid video |
| Expired preview URL | Reauthorize and refresh scoped grant; preserve player position |
| Malicious prompt/markup/URL | Treat source as data; reject unsafe content; no arbitrary execution |
| OAuth state replay/session mismatch | Reject callback and restart safe flow |
| Unsupported/doubly connected account | Generic error; allow download independently |
| Schedule cancel vs due claim | Atomic revision/state check; explain if already started |
| Reconnect different account | Pause existing intent; require explicit replacement approval |
| Publish timeout after submission | Outcome unknown and reconciliation; block duplicate publishing |
| Scheduler late beyond window | Needs attention; no unexpected late post |
| Delete while rendering/publishing | Tombstone, revoke grants, cancel where safe, reconcile external action |
| External post deleted | Retain history; never repost automatically |
| License/attribution incompatibility | Block prohibited export/publish; retain permitted private workflow |

## 14. Security, budget, licensing and accessibility

### 14.1 Security and privacy

- Enforce owner checks at every route, nested lookup, job, asset authorization, callback and worker; test with unrelated accounts and guessed IDs.
- TLS, secure session cookies, server-only credentials, least privilege R2 access, signed Inngest events, attempt-scoped renderer grants and encrypted Instagram tokens.
- Input validation, length caps, origin checks, safe relative return URLs, rate limiting and strict provider endpoint allowlists. No arbitrary fetch, shell execution or generated code.
- Escape rendered strings; no raw AI HTML/SVG injection. Trusted component registry, sanitized/allowlisted geometry and font assets. Restrict CSP/referrer and permitted media origins. Never expose auth/token/secret data in stack traces.
- Send only required content to each external provider; warn about relevant data-use terms before enabling live service. Keep diagnostic logs minimal; no audio text/full prompts, access URLs or raw tokens. Restricted raw failure artifacts for troubleshooting only.
- No browser secret keys; no client-controlled owner identity. No cross-owner private asset reuse. No public storage bucket or shared-session cache.

### 14.2 Free-tier and licensing policy

Goal is ₹0 additional subscription expenditure, not guaranteed zero service charges or unlimited usage. Do not purchase or silently activate billable compute, overages, upgrades or new providers. Provider allocations change and account-specific restrictions matter. This document does not assert current pricing or verify billing configuration.

| Resource | Guardrail |
|---|---|
| Gemini | Confirm actual eligible model/access/data terms; compact context; bounded repair; cache and explicit model configuration |
| ElevenLabs | Verify remaining quota, eligible voice IDs, license/attribution and intended use before synthesis or export/publish; reuse scene audio |
| Remotion/render | Verify relevant license; preview before final render; pin compute budget/duration/concurrency and stop abandoned runtime |
| MongoDB / Vercel | Verify free eligible configuration, transaction/runtime support, intended-use terms and any billing exposure |
| R2 / Worker | Private bucket + app-side conservative storage/request budgets, monitor actual aggregate account usage and overage exposure |
| Inngest | Verify execution/step limits, cadence and function duration; bounded scans and polling |
| Meta | Verify eligible account/app access, limits and output rights; no separate social subscription planned |

Use provider dashboards, existing job records, conservative configurable request/storage/runtime limits, audio reuse and bounded retries. Start with one hosted render globally. Do not build a credit ledger, billing UI or separate reservation subsystem. Enforce shared limits through existing atomic job/claim mechanisms where necessary. Verify billing settings and stop before exceeding authorized usage; if exposure cannot be bounded, keep the affected capability local or fixture-only until a compliant alternative is approved.

Preserve provenance and license/attribution requirements with output version. Confirm permitted voices and use cases (including whether free narration output can be posted, requires attribution or is restricted to non-commercial use), Remotion license and original/authorized fonts/assets. Do not infer permission from a successful API response. Gate prohibited publication and export as applicable; show users clear permitted next actions.

### 14.3 Usability and accessibility

Desktop authoring, responsive mobile review/download/publish controls. Keyboard navigation, visible focus, accessible control labels and dialog focus restoration, readable contrast and no rapid flashing. Narration text accessible in storyboard. Announce meaningful stage changes rather than every poll. Respect reduced-motion preference for web UI; do not unexpectedly alter approved encoded video. Identify AI narration where required. Clear save/progress/error messages and action-specific prerequisites.

## 15. Observability and performance

Use existing structured server logs plus durable job/attempt/publish records. No separate analytics platform. Correlation ID follows command → workflow → provider → render → asset → publication. Record safe stage timings, queue delay, completed scene counts, model/build provenance, usage estimates and observed consumption, cache hits, failure category, encoded size/duration and render resource usage where available.

Monitor outbox age, stale leases, orphan compute, unknown outcomes, overdue schedules, R2 growth and remaining allowed API usage. Redact sensitive content. Operator can inspect diagnostics and run restricted recovery; no external user analytics or admin dashboard.

Initial performance objectives (not SLA): ordinary CRUD p95 near/below one second and async command acknowledgment below two seconds under small internal load excluding external latency; preview-readiness benchmark aim about five minutes. Measure p50/p95 preparing/rendering/upload separately. Keep paginated indexed dashboard queries, bounded prompts and visual complexity, reuse checkpoints. Estimate storage as users × videos/user × retained versions × measured asset bytes/version; measure actual assets rather than generalizing from a single local 6.87 MB MP4. Review account limits before increasing concurrency.

Quality targets from PRD: 100% accepted media passes format/duration and authorization; sample cue timing aim ~200 ms; at least 80% supported topics judged usable after no more than two revisions and aim 95% supported-set generation success, evaluated rather than guaranteed. Zero cross-user access and unintended duplicate posts are hard release blockers. Track active creator time (initial median aim <=10 minutes), first successful output and repeat-use observations without building an analytics product.

## 16. Repository, deployment and configuration

### 16.1 Target repository layout (additive, inspect actual files first)

```text
VideoCraftAI/
  documents/
    VideoCraft_AI_PRD_V1.md
    VideoCraft_AI_Pipeline_Technical_Design_V1.md
    VideoCraft_AI_System_Design_V1.md
    VideoCraft_AI_Database_Design_V1.md       # next document
    VideoCraft_AI_API_Design_V1.md            # next document
  app/                   # Next.js pages, shared layouts, route handlers
  components/            # dashboard/editor/player/status UI
  src/
    auth/                # Better Auth + approved access
    config/              # typed environment, feature flags, budget limits
    contracts/           # preserve existing versioned schemas
    db/                  # Mongo client, repositories, indexes, migrations
    domain/              # project, revision, approval, operation, publish commands
    providers/           # Gemini, ElevenLabs and Meta adapters
    planning/            # prompt/catalog/context/diff/validation
    visuals/             # existing vector interpreter, semantic registry/motion/theme
    timing/              # existing alignment, timeline, captions
    video/               # existing React/Remotion compositions
    pipeline/            # existing reusable execution/checkpoints/validation
    render/              # local + isolated adapter
    storage/             # local + R2 artifact store, hashes and grants
    workflows/           # Inngest jobs, outbox, scheduler and recovery
    cli/                 # retain developer commands
  workers/media/         # Cloudflare Worker gateway
  scripts/               # provisioning, index migration, diagnostics
  fixtures/              # deterministic non-secret inputs
  tests/                 # existing + new app integration tests
  examples/
  runs/                  # ignored local media/manifests
  AGENTS.md
  PROJECT_STATUS.md
  DECISIONS.md
  .env.example
  package.json
  package-lock.json
```

This is a target structure, not a claim that these paths already exist. Preserve tested modules and CLI, introduce shared interfaces incrementally, and keep domain code independent of CLI exits, local paths and Next request objects. Use local and R2 implementations of the same artifact store. Retain fixtures and tests.

### 16.2 Environments and deployment

| Environment | Strategy |
|---|---|
| Local development | Next.js + local Inngest development runtime, fixture providers and local renderer; isolated DB/bucket when testing real adapters |
| Hosted staging/internal test | Vercel web, separate Atlas DB and R2, Inngest, Worker and verified Sandbox candidate, designated authorized test accounts and credentials |
| Internal release | Stable callback origin, approved emails, verified workloads/terms, environment-specific secrets, monitoring and cautious limits |

Use transaction-capable Mongo configuration for local/integration tests. Do not point preview branches to production data or allow automatic publication from tests. Start Meta setup/access investigation during foundation, not after rest of implementation. Deploy web and Worker independently but pin compatible internal contracts. Manage indexes and additive migrations in explicit versioned steps; read old schema safely before backfill/enforcement. Retain renderer builds referenced by active jobs; do not replace them mid-flight. Rollback web changes without silently downgrading DB data or invalidating frozen specs.

### 16.3 Configuration groups (illustrative; exact names reconcile with repo)

| Group | Server-only examples / concerns |
|---|---|
| Database/auth | Mongo URI/database, Better Auth secret/base URL/trusted origins, approved-email configuration |
| Planning | GEMINI_API_KEY, GEMINI_MODEL, GEMINI_REQUEST_TIMEOUT_MS |
| Speech | ELEVENLABS_API_KEY, ELEVENLABS_MODEL, configured verified male/female voice IDs |
| Storage/media | R2 account, bucket and scoped credentials, Worker origin/service authentication |
| Workflows | Inngest event/signing configuration, environment identifiers and stage limits |
| Renderer | Supported runtime identity/credentials, pinned build, deadlines/slots, scoped transfers |
| Instagram | Meta app ID/secret, pinned Graph version, callback URL, token-encryption key ring |
| Features/limits | Enabled voices/registry entries, preview/render/publishing gates, per-operation resource budgets |

Use ignored local environment files and secure deployment secrets. .env.example contains placeholders only. No secrets in NEXT_PUBLIC_ values, browser bundles, logs or Git. Missing configuration disables the affected capability; missing Meta setup must not block export. Pin tested dependencies.

## 17. Implementation and verification plan

Implement coherent milestones using existing tested code and regression fixtures. Run live provider and publishing tests only within explicitly authorized usage. Record evidence and blockers; preserve previous successful artifacts.

### 17.1 Delivery milestones

| Phase | Implementation | Exit gate |
|---|---|---|
| 0 — Engine foundation (existing, partially verified) | Reuse existing engine and regression tests; retain unresolved quality, duration, voice and hosted gates | Verify remaining gates before production acceptance |
| 1 — Application foundation | Next.js shell, approved-email auth, owner-scoped Mongo repositories, dashboard/profile/preferences, autosave, versioned project persistence | Two-user isolation, stale save conflict, account switch, persistence |
| 2 — Idea/storyboard | All six relevant input settings, categories/duration, assistant context, valid plans, manual/AI scene edits, immutable story approval | Fresh supported AI plan and usable visual review; fixture fallback strictly test-only; no unnecessary voice calls |
| 3 — Generate/review/export | R2/media gateway, Inngest, preparation jobs, ElevenLabs, alignment, themes/captions, Remotion Player, isolated final render and version review | Verified voices/duration, preview parity, hosted/cost benchmark, recovery and successful download |
| 4 — Instagram | Optional post copy, OAuth, frozen payload, publish worker, scheduling, reconciliation | Real eligible authorized account, correct now/scheduled publication, no duplicate posts, rights verified |
| 5 — Internal release | Security and race tests, representative quality, responsive UI, operational runbook | All required PRD acceptance checks, no unresolved release-blocking gates |

Auth/storage/Meta setup dependencies may proceed in parallel as non-code setup tasks; no need to block independent foundation on further paid visual experiments. No automatic external publish or experimental provider activation.

### 17.2 Test layers and required evidence

| Layer | Required coverage |
|---|---|
| Existing pipeline regression | All current tests, stable fixture hashes, legacy contract compatibility, command behavior, deterministic preview/timeline, cache reuse |
| Planning and visuals | Valid compact JSON, unsupported shapes, invalid geometry/IDs/paths/cues, semantic mismatch, source/meaning preservation, scoped revision changes; new-topic live subset |
| Audio/timing | Eligible male/female voices, pronunciation, display/spoken mapping, repeated cues, corrupt/empty audio, duration bands, frame bounds and no fabricated captions |
| Themes and captions | All three styles/themes, no AI/TTS call for appearance-only changes, actual measured widths, phone-size legibility |
| DB integration | Transactions, unique active slot, command idempotency, CAS, outbox failure/redelivery, lease/fencing, stale attempts, revision history |
| Auth/ownership | Two unrelated users, nested ID forgery, media/job/status isolation, account switch, disabled access, session expiry |
| Workflow | Browser closure, worker interruption after each side effect, safe bounded retry, ambiguous provider request, cancel race, earlier media survives failure |
| Storage/media | Private bucket, hash verification, scope/expiry/revocation, HEAD/Range, expired URL refresh, deletion, orphan recovery, no unauthorized access |
| Renderer | Local parity, hosted Linux/fonts/codec, detached attempt recovery, runtime resource consumption, cleanup; no AI calls during render |
| Browser | Sign up/in → dashboard → idea → storyboard → preview → final render → review/download; manual and AI revision, refresh/autosave, keyboard/mobile |
| Instagram OAuth | Wrong state/session, denied scopes, unsupported account, destination collision, token refresh/reconnect/disconnect and gated live access |
| Publishing | Exact approved payload, Meta ingestion, confirmed immediate and scheduled tests, double click, unknown outcome, claim/cancel race, seven-day bound, DST/timezone, 15-min cutoff |
| Quality | 20-topic fixture-based evaluation across categories and representative authorized live renders; 30/60/90 durations; both voices; novel/custom diagrams, expressive storytelling, charts, acronyms and long labels |

Human review scorecard follows pipeline design: factual/narrative coherence, visual relevance and premium motion, pronunciation/voice continuity, caption readability, willingness to publish. Use actual playback and phone-size inspection, not just stills. Aim >=4/5 on critical criteria, no misleading diagrams, absent speech or unreadable captions. Log actual model/voice/runtime, credits/tokens, scene/caption timing, latency and output integrity. Do not require 20 costly live calls: use fixtures plus budgeted representative real responses/renders enough to evaluate release gates.

Every required PRD feature is mapped below; the system design adds infrastructure needed to deliver these features, not additional product scope.

| PRD requirement | Design sections |
|---|---|
| FR-01 Authentication/private account | 3, 4, 5, 14, 17 |
| FR-02 Dashboard/project persistence | 3, 5, 10, 11 |
| FR-03 Source input/configuration | 1.2, 3, 6, 7 |
| FR-04 AI brainstorming assistant | 6.2, 7, 8 |
| FR-05 Gemini storyboard/structured outputs | 6.1–6.3, 7, 8 |
| FR-06 Hybrid visual/animation system | 6.3, 9, 17 |
| FR-07 English narration | 6.4, 8, 14, 17 |
| FR-08 Timeline/audio synchronization | 6.4, 8, 9 |
| FR-09 Captions/themes | 1.2, 6.4–6.5, 9, 17 |
| FR-10 Scene/manual/conversational editing | 3.3, 6.5, 7, 8 |
| FR-11 Background jobs/progress/recovery | 5, 8, 9, 11, 13 |
| FR-12 Preview/final render/export | 3, 6.1, 8–10 |
| FR-13 AI publishing assistant | 1.2, 5, 7, 12.1 |
| FR-14 Instagram connection | 4, 5, 12.2, 14 |
| FR-15 Publish now | 5, 10–12, 13 |
| FR-16 One-time scheduling | 5, 8, 11–13 |
| Cross-cutting cost/security/acceptance | 1, 13–17 |

## 19. Decisions, implementation gates and next documents

### 19.1 Architecture decisions

- Use a modular monolith, Better Auth/MongoDB, Inngest, private R2/Worker gateway, isolated render adapter and Instagram Login.
- Preserve all V1 product capabilities and reuse the existing engine.
- Gemini primary with validated data, ElevenLabs narration, React/Remotion rendering. No general provider router or AI-generated executable React in V1.
- Interactive preview gate before encoding (our PRD), separate final MP4 approval, exact frozen publishing confirmation.
- Use minute-based one-time scheduling with five-minute minimum, seven-day maximum and 15-minute lateness window.
- Preserve controlled free-tier policy, owner privacy and durable operation integrity; keep implementation small by using shared services instead of adding infrastructure unnecessarily.

### 19.2 Setup/verification gates (not settled by documentation)

| Gate | Evidence needed before affected capability |
|---|---|
| Dependency/runtime compatibility | Actual lockfile baseline, matching Remotion packages, supported Next/React/Node, transaction-capable Mongo |
| Automatic AI output quality | Fresh valid relevant plans on representative topics, accurate/narrative visuals, motion acceptance, bounded usage; independently verify revised schema |
| Voice and duration | Two eligible auditioned English presets, rights/attribution, real 30/60/90 acceptance and revision reuse |
| Hosted render and budget | Sandbox actual account eligibility, scoped transfers, detached status/recovery, font/codec parity, resource/cost benchmark |
| Private media | Configured R2 and Worker, correct range delivery and authorization/revocation, Meta fetch capability |
| Inngest and database durability | Verified SDK/config, bounded jobs/dispatch/schedule scans, claims and recovery |
| Instagram setup | Official API version, permission/account eligibility/app review, token/ingestion constraints, real authorized tests |
| Usage rights/free tier | Current applicable terms, quotas, automatic billing exposure and controls for all providers/infrastructure |
| Internal release | Acceptance suite, visual/listening review, operator recovery and documented limitations |

These are not requests to change the product. Where feasibility fails, preserve working assets, stop the affected capability and seek approval before any material architecture, scope or cost change.

### 19.3 Documentation sequence

1. Review and approve this System Design.
2. Database Design: exact MongoDB document schemas and relationships, ownership/indexes, partial unique constraints, version and approval snapshots, lifecycle/TTL, transactions and claim predicates, examples and migration plan.
3. API Design: endpoint list, method, request/response schema, authorization, idempotency/revision semantics, state/error envelopes, service route signatures, validation examples and test mapping.
4. UI/UX design and review before full frontend implementation, using original VideoCraft AI design.
5. Milestone implementation on the existing repository, keeping status/decisions and test evidence.

### 19.4 Implementation references


Official implementation references (verify current documentation and account capabilities during integration):
- Next.js: https://nextjs.org/docs
- MongoDB transactions: https://www.mongodb.com/docs/drivers/node/current/crud/transactions/
- Gemini: https://ai.google.dev/gemini-api/docs
- ElevenLabs: https://elevenlabs.io/docs
- Remotion: https://www.remotion.dev/docs/ and https://www.remotion.dev/docs/player/
- Inngest: https://www.inngest.com/docs
- Vercel Sandbox: https://vercel.com/docs/sandbox
- Cloudflare R2: https://developers.cloudflare.com/r2/
- Cloudflare Workers: https://developers.cloudflare.com/workers/
- Meta Instagram API: https://developers.facebook.com/docs/instagram-platform/

**Design approval does not imply implementation or provider availability.** No service has been provisioned, no provider usage consumed, no repository changed, and no deploy or publish performed by producing this document.
