# VideoCraft AI — Decision log

Baseline: 2026-12-19. Product decisions follow the finalized PRD; technical details follow the pipeline design. Append dated decisions with rationale, status, impact and evidence; do not silently replace earlier decisions.

| ID | Decision | Rationale | Status |
|---|---|---|---|
| D001 | VideoCraft AI; short-form animated video platform | Clear product positioning | Approved |
| D002 | Four categories; 30/60/90-second targets; English; two Indian English voices | Flexible but bounded V1 | Approved; voice IDs unverified |
| D003 | Prototype first, standalone Node.js/TypeScript, then full application architecture | Prove core output before building dashboard | Approved |
| D004 | Gemini structured planning; ElevenLabs scene-level speech/alignment; React/Remotion rendering | Separate planning, speech and rendering responsibilities | Baseline; model access and voice continuity to test |
| D005 | Trusted reusable components plus validated declarative vector data | Flexible visuals without arbitrary code execution | Required; generated executable code optional isolated experiment only |
| D006 | Actual audio duration and phrase alignment drive timeline/captions | Avoid estimated or fabricated synchronization | Approved |
| D007 | Immutable approved plans, stable IDs, hashes, checkpoints and targeted regeneration | Reliability and reduced API usage | Baseline |
| D008 | Local filesystem and sequential orchestration first; fixture mode default | No cloud infrastructure or AI consumption for P0/P1 | Approved |
| D009 | Future Next.js, Better Auth, MongoDB, R2, Inngest, Vercel and Meta integration | Reuse tested engine in full application | Baseline; hosted rendering and access gated by verification |
| D010 | Zero additional subscription target; no unauthorized paid usage | Budget constraint | Approved; free tiers and licensing require verification |
| D011 | First live video 30 seconds; longer samples and both voices later | Reduce initial experimentation cost | Prototype plan |
| D012 | Basic manual/AI revisions, caption presets, themes and publishing assistant retained | Preserve approved enhancements without scope creep | Approved; publishing assistant deferred to application |

## Pending technical choices
Exact package/runtime versions, model/voice IDs, tested duration tolerance, vector limits, speech continuity, retry/hold settings and hosted compute. Record evidence before promoting provisional defaults to verified decisions.

## P0 implementation decisions — 2026-12-19

Implemented on feature/p0-foundation and pending owner review. Evidence is recorded in PROJECT_STATUS.md and tests/foundation.test.ts.

| ID | Decision | Reason and impact |
|---|---|---|
| D013 | Pin Node 24.13.1 and run TypeScript directly with Node's test runner. Keep Zod as the sole direct runtime dependency. | Node executes the erasable TypeScript used here. TypeScript and Node declarations provide a separate strict check. The npm lockfile reproduced the installation offline. |
| D014 | Give each fixture a local project and derive its version from a canonical SHA-256 digest of the validated draft. Store the full canonical plan hash in a separate approval. | Repeating an identical draft gives the same location. Sorting object keys makes formatting irrelevant, while array order preserves narration and scene order. The approval binds the resolved content and local identity. |
| D015 | Keep deterministic plan/review bytes separate from real audit timestamps. Verify recorded artifact hashes and identities on repeat use. | Independent runs can reproduce the storyboard exactly and still record when work happened. A repeat run leaves its successful checkpoint intact. |
| D016 | Use a per-run exclusive file lock, an application-controlled artifact vocabulary, and same-directory temporary writes followed by rename. | Cooperating CLI processes serialize updates. A new plan version preserves prior artifacts. Replacing a completed immutable artifact with different bytes fails. A leftover lock after abrupt termination requires inspection. |
| D017 | Limit P0 to four named hand-authored fixtures and a bounded declarative object vocabulary. | Each category has a reviewable plan, including one vector example. All persisted sample runs await an explicit local operator action. Media and the full evaluation set belong to later milestones. |

## P1 decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D018 | Work directly on main for this individual project. Owner approval is required before commit or push. | Owner simplified the Git workflow. AGENTS.md records it. |
| D019 | Use one frame-driven React composition for Studio, programmatic MP4 and representative stills. | The preview and renderer consume the same fixture plan and synthetic frame compiler. The approved water-cycle run exercised both component and vector modes. |
| D020 | Label fixture timing explicitly and render a silent stream. | P1 can exercise caption and animation boundaries without synthesizing speech or claiming real alignment. Verified 420 frames and no audio stream. |
| D021 | Interpret strict vector objects through trusted SVG elements with bounded coordinates, group references and an explicit path-command vocabulary. | Fixed commands and numeric transforms keep external code and arbitrary markup out of the renderer. Invalid groups and paths are covered by tests. |
| D022 | Validate the encoded MP4 with a stream probe and a full decode before saving success. | A metadata-only check cannot exercise every encoded frame. The Windows compositor requires an explicit supported encoder for FFmpeg's null output. |

## P1.1 decisions

| ID | Decision | Rationale and impact |
|---|---|---|
| D023 | Keep topic-specific art in separately versioned fixtures. Optional art direction, bounded geometry, tokens and cue options extend the existing schema. | Coastal landscape and technical schematic share one trusted renderer. Existing fixture hashes remain valid. |
| D024 | Generate draft stills in a separate review directory keyed by plan and engine inputs. Reserve MP4 rendering for approved plans. | Repeated review renders verify immutable bytes while preserving earlier approved evidence. Legacy successful renders without a matching engine fingerprint are archival only. |
| D025 | Use fixed portrait illustration and caption regions, system serif titles and sans-serif captions. | Both topics can be inspected at mobile size with deterministic synthetic timing. Final visual acceptance remains with the owner. |

## P1.2 decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D026 | Add opt-in hook, split, and detail layouts within the existing versioned scene contract. Use trusted gradient tokens and a shared caption layer. | Geometry stays declarative. Old plans retain their original renderer path. The fixture review exercises the two palettes and both visual modes. |
| D027 | Resolve flow, stagger, and focus to the existing phrase anchors. Compute group staggering, easing, and depth in the renderer. Keep wipes visual-only. | Water Atlas replaces 30 hand-authored translations with three flow beats. Tests cover the start, settle, end, short-scene wipe, and rejection of invalid cues. Synthetic fixture timing continues to stand in for later measured alignment. |
| D028 | Keep P1.2 fixtures and review artifacts separate from prior plans. Sample openings, representative beats, both sides of each wipe, and final frames. | Renderer changes participate in the review fingerprint. The owner decides visual acceptance after playback. Preview evidence supports implementation review independently of any approved full export. |

## P2.0 decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D029 | Use the Gemini Developer API REST endpoint with structured JSON and an explicitly selected free-tier-eligible Flash model. | Node fetch adds no dependency. The model GET checks access and generation support. The operator confirms the project's Free Tier and quota in AI Studio. The live check awaits a key. |
| D030 | Journal each attempted request before sending it, preserve the response exactly, and validate the plan before creating the approval checkpoint. | One corrective request is available for a completed invalid storyboard. Unknown outcomes stop. Remotion consumes the saved plan with synthetic timing, and provider credentials stay in the Node CLI. Mocked verification passed. |
| D031 | Use a configurable five-minute default deadline for storyboard POSTs and report only redacted transport diagnostics. | The first live POST left a journal entry and no response. An explicit recovery flag may spend the one remaining request after owner review of usage. It preserves the first attempt and the existing two-request limit. Verified with mocks only. |

## P2.0 offline compatibility decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D032 | Compact provider geometry arrays and explicit per-kind prompt instructions. | The wide optional-field provider schema led to irrelevant points and missing style fields. The new schema is small and the local discriminated Zod contracts remain authoritative. Live acceptance still needs authorized verification. |
| D033 | Narrow deterministic normalization before strict validation, with a per-field audit. | Decode packed geometry, remove only mathematically redundant landmarks, supply safe style defaults, and preserve unambiguous hierarchy via explicit groups. Reject ambiguous geometry, unknown keys, invalid supplied values and unresolved references. The archived Gemini response yielded a valid unchanged-narration plan with 49 recorded edits. |
| D034 | Expose a credential-free offline replay command and integrity-checked saved-run stills. | Reuse the exhausted experiment without new calls. Preserve the original failure report and response, retain immutable plan approval boundaries, and fingerprint previews against the Gemini composition source. |

## P2.1 decisions

| ID | Decision | Rationale and evidence |
|---|---|---|
| D035 | ElevenLabs timestamp REST adapter with Multilingual v2 and configured voice preset IDs, explicit per-run character budget and Free Tier/voice checks. | A single request returns scene audio and alignment. No automatic retry on unknown outcomes; original response retained. Official contract and mocked requests verified, actual account access pending. |
| D036 | Separate owner/project speech cache and dependency-keyed production from approved storyboard. | Visual/caption changes can reuse compatible speech; changed text, pronunciation, voice/model invalidate relevant clip. Original approval and prior outputs are preserved. Repeating the narrated demo reused all four assets and the verified MP4. |
| D037 | Compile end-exclusive scene frames from decoded PCM lengths and word spans from validated character alignment. | Preserve actual speech length, reject missing or unreconciled alignment, invalid cue intervals and out-of-band live duration. Three caption presets use the shared editorial layer and timed words. |
| D038 | Use separately labeled Windows speech clips for offline integration and test-only approval. | Whole-scene SAPI word-event offsets were inconsistent; measured clip boundaries make mock timing reproducible without fabricated live alignment. 71.133-second H.264/AAC MP4 passed full decode; the 30-second target band deliberately failed and source Gemini plan remains unapproved. |
| D039 | Accept explicit topic/script and narrator inputs to the existing Gemini CLI with an independent bounded journal per input. | Continue the local workflow beyond the solar experiment without resetting its exhausted budget. New input behavior was verified using mocks only. |

## P2.1 live verification preparation

| ID | Decision | Reason and evidence |
|---|---|---|
| D040 | Create a separately reviewable factual narration revision for the saved solar plan before speech. | Existing narration implied DC directly powers the home and oversimplified charge separation. DOE references support the revised wording. Original Gemini artifacts retained, exact changes audited, both versions awaiting approval. |
| D041 | Cap the proposed controlled test at 413 input characters on a verified free account. | Four corrected scenes total 413 characters and 62 words. Credentials and voice IDs missing; no provider calls made. Verify account quota and Free Tier eligible voice before the explicitly authorized speech requests. |

| D042 | Preserve the authorized 413-credit budget when preflight lacks required read-only scopes. | Owner approved revised plan; ElevenLabs rejected subscription, model and voice metadata requests with missing_permissions. Zero speech requests, so no credits consumed. Resume after read scopes are enabled and actual eligibility checks pass. |

## P2.1 live review completion

| ID | Decision | Reason and evidence |
|---|---|---|
| D043 | Permit the configured Sarah voice for the explicitly approved one-time technical test. | Free Tier and Multilingual v2 verified. Sarah and Adam are American English; none of the 21 accessible voices matched Indian English. The product narrator requirement remains open. Actual usage 330 credits across four requests. |
| D044 | Explicit cache-only duration exception for technical review, while retaining the production duration gate. | Measured speech yielded 25.167 seconds. Owner approved a review-only MP4 from the unchanged speech. Cache-only mode forbids new requests before journaling. Saved production QA marks out-of-band-review-only; 42 tests passed. |
| D045 | Verify a completed interrupted run by its immutable production manifest and media, avoiding rerender. | All 17 hashes, four cached responses, deterministic timeline and captions, engine fingerprint, media profile and full decode passed. Retain the original output and require human visual/listening review. |

## P2.2 decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D046 | Add a 20-object trusted semantic library within the existing vector scene contract. | Reusable original illustrations communicate recognizable concepts without per-topic React videos. Existing primitive and ProcessFlow paths remain supported; remote resources and arbitrary code excluded. |
| D047 | Use bounded automatic arrangements and semantic connectors, with explicit placement when necessary. | One to three subjects and up to six validated relationships reduce coordinate burden. Trace/activate support phrase-driven flow and state, and label alternate placement reduces collisions. |
| D048 | Keep Gemini wire shape schema flat and instruct creative direction through catalog, subject order, relationships and motion. | Strict local parsing and audited packed-coordinate decoding retained; fresh provider schema complexity and art direction remain unverified. |
| D049 | Use separately audited offline-authored visual comparisons and immutable cached live speech. | Recreated 25.167-second solar MP4 with identical audio and word times, 8 beats and highlighted captions; API and habit fixtures show reuse. 50 tests passed. Review-only status and original production requirements remain enforced. |

| D050 | Reuse completed P2.2 review artifacts after interruption and restore the status overview. | Saved output already matched the current implementation fingerprint and all 17 artifact hashes. Full decode and 50 regression tests passed again. Historical overview reconstructed from the committed P0 status, decision log and archived evidence after an earlier status update dropped those sections. No rerender or provider requests. |

## P2.3 decision

| ID | Decision | Reason and evidence |
|---|---|---|
| D051 | Explicit single-attempt Gemini mode and silent review render entry point. | User authorized one request for a fresh noise-cancelling headphone plan; model GET passed, POST returned HTTP 503, journal retained. No retry or fabricated visuals. TypeScript and 51 tests passed; fresh visual evaluation remains blocked. |

| D052 | Stop the P2.3 experiment after the explicitly authorized second POST also returned HTTP 503. | Identical topic and existing journal retained; both requests exhausted with no returned storyboard. Preserve failure report and avoid any further generation without new authorization. |

## P2.3 Groq experiment decision

| ID | Decision | Reason and evidence |
|---|---|---|
| D053 | Add an explicit Groq-only experimental CLI with one immutable request journal and best-effort structured output. | GPT-OSS 120B is listed on the Free Plan and model metadata confirmed active. Reuse identical creative direction, schema and strict validation without SDK or fallback. One POST returned 3,450 tokens; raw response preserved. |
| D054 | Reject the generated Groq storyboard and preserve the initial quality evidence. | Invalid motion fields and visual discriminator failed strict parsing. Cue phrases/IDs, connector reference and arrangement are also incompatible; person/photon/particle substitutions do not depict headphones or wave interference. Creative repair would invalidate the experiment. No render and no retry; 53 tests and TypeScript passed. |

## F01 application foundation decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D055 | Extend the existing package with a root Next.js App Router application on dev. | Owner selected dev for full-stack milestones. Next 16.5.3 supports the existing React 19.1 and Node 24 baseline. Separate tsconfig.web.json retains the engine's original NodeNext configuration and tests; no second app or engine rewrite. |
| D056 | Implement Midnight Plum and Citron via shared CSS tokens, local variable fonts and reusable UI elements. | Approved Stitch references specify Inter and Space Grotesk. Fontsource packages keep fonts local and Lucide supplies consistent navigation/control icons. Original artwork is identified as concept art; F21 retains the premium homepage animations. |
| D057 | Keep F01 route shells explicitly preview-only until persistence and authentication are implemented. | No fake project data, user, saved status, voice availability or provider effects. Preview project ID is isolated and unknown IDs rejected. Future application services/repositories belong in src/server with route handlers under app/api; session ownership and persistence start in later milestones. |

## F02 database foundation decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D058 | Keep the native MongoDB client and repository module under src/db, with separate runtime and operator credential files. | Lazy bounded shared pool, server-only marker, safe errors, no database dependence during public builds. Runtime .env.local and operator-only .env.db-migration are ignored, avoiding accidental migration configuration in the Next.js runtime. |
| D059 | Initialize eight phase-one collections with strict BSON and Zod validation and only initial correctness/access-path indexes. | Final Database Design requires incremental collections. Preserve engine schema with generated structural MongoDB validator and semantic Zod validation; BSON Long counters and canonical draft hashes protect consistency. Better Auth collections and later workflow/publishing collections remain for assigned milestones. |
| D060 | Execute a named checksummed migration explicitly, with leased checkpoint and drift verification. | Initialization is repeatable and preserves existing data; no migration on ordinary web requests, no silent index/validator changes. Real replica-set tests verified lease recovery, duplicate protection and altered checksum/index rejection. |
| D061 | Test against disposable MongoDB 8.0.12 replica set before requiring Atlas credentials. | Driver 7.7.0 and memory-server 11.3.0 pinned, 11 new DB tests and 53 existing regressions passed. Snapshot/majority transactions, rollback and stale CAS verified. Atlas Free cluster access and privileges remain pending owner setup; F03 not started. |

| D062 | Retain Atlas Legacy connection URI after SRV ECONNREFUSED. | Owner confirmed separate configured runtime/operator credentials, all eight F02 collections created, migration 001-foundation completed and both transaction checks passed. Legacy standard connection string is supported by the existing driver configuration. F02 Atlas verification complete. |

## F03 authentication decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D063 | Pin Better Auth 1.7.31 with its bundled matching MongoDB adapter and nested Zod 4. | Avoids peer dependency conflicts while preserving the existing root Zod 3 engine and deployed F02 checksums. 53 pipeline and 11 database tests passed. |
| D064 | Expose only four application session facade routes; store DB-backed seven-day sessions, use strict same-origin JSON and no cookie cache. | Supported Better Auth password/session APIs forward cookies without exposing tokens. Session creation and reads check enabled admission; middleware/page protection is reserved for F04. Real production HTTP smoke rejected the native route and cross-origin request. |
| D065 | Use a single-use hashed invitation with atomic claim, exact preassigned auth user ID, and separate atomic activation/consumption plus preferences. | Better Auth signup transaction is distinct from application activation; auto sign-in disabled and no session until exact account is confirmed. Ambiguous claims require operator review; local concurrency, expiry, unrelated account and recovery tests passed. |
| D066 | Use MongoDB rate-limit reservations and HMAC subjects, and explicit 002-auth operator migration. | Concurrent attempts cannot bypass thresholds or expose email/IP in counters. F02 validators remain unchanged. Atlas setup completed, second run verified, runtime reads passed across all four adapter collections. Seven authentication tests passed; no real accounts provisioned. |

## F04 authentication UI decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D067 | Connect the Stitch auth forms through the existing same-origin session endpoints and share credential schemas between browser and server. | The invitation retains its case, registration enforces the approved password minimum, and feedback preserves generic account denials. Desktop Edge verified form behavior and both successful and rejected registration. |
| D068 | Check verified sessions at each private page entry point and restrict return destinations to implemented private routes. | A request-local session read is shared with the layout. Direct anonymous requests to all tested dashboard, settings and project routes redirected with no-store. A stored session with disabled admission was denied. |
| D069 | Use full-page navigation after login, registration and confirmed sign-out. Recheck focused private tabs and handle the session deadline. | This clears the current client route state after identity changes. Browser checks verified return navigation, logout revocation, expiration feedback and rejection of disabled sign-in on the production build. |

## F05 project management decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D070 | Reuse the owner-scoped project and command repositories for P01–P05. Snapshot the owner's saved voice preference when creating the initial draft. | Project, draft, conversation and receipt are accepted together. A concurrent same-key request replays the winning receipt after authorization. Replica-set tests verified concurrent replay, foreign access denial and revision conflicts. |
| D071 | Use signed, owner-bound cursor pagination on the existing update-time and ID index. | The token is bound to the list route, filter and descending order and expires in 24 hours. Tests verified stable tie-breaking and rejection of foreign, expired and altered cursors. |
| D072 | Tombstone and fence deletion in the same transaction as the cleanup job, outbox event and receipt. | Separate post-commit cleanup can resume from the same DELETE key. It scrubs supported local records only after checking dependencies and leaves later-stage work queued. The deletion receipt and status are available to the admitted owner. |
| D073 | Add a separate operator migration for the cleanup job and outbox variants. | `003-project-cleanup` installs the two new validators and their initial indexes. Both install and verify succeeded on disposable MongoDB. The existing foundation and auth migration checksums remain valid. |

## F06 dashboard and library decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D074 | Use the existing studio shell and approved Stitch dashboard artwork. Render timestamps and independent status badges from F05 ProjectView responses. | The dashboard and library share their cards and actions. Desktop and emulated mobile checks verified real persisted project data and responsive layouts. |
| D075 | Add an optional literal title query to the owner-scoped projects list and bind it to the cursor. | A search can find matching projects beyond the first page without fetching the full library. Tests verified query, filter and owner isolation and validation before MongoDB access. |
| D076 | Create projects on explicit form submission and preserve the pending request across a reload in the same browser tab. | Opening the creation page has no write effects. Browser verification confirmed that retrying an accepted creation whose response was lost reused its key and opened a single saved project. |
| D077 | Retain explicit revision review for rename and use a native confirmation dialog for deletion. | A stale rename can reload current details and preserve typed text. Browser checks verified same-project navigation, keyboard cancellation and focus return, and immediate removal after confirmed deletion. |

## F07 Idea draft and autosave decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D078 | Use owner-scoped P06/P07 Idea configuration saves with expected draft revision, canonical content hash and an atomic parent revision mirror. | Concurrent PATCH requests produce one successful save and one 409. Identical content preserves its revision; changing Idea fields preserves the working storyboard and marks it stale. Existing immutable pipeline artifacts and migration definitions are unaffected. |
| D079 | Debounce Idea changes for one second and serialize PATCH requests against the last acknowledged revision. | Typing during a save is queued. After an uncertain response, read the current draft before deciding whether to retry. Explicit conflict resolution reapplies the locally changed fields to the latest saved version, retaining unrelated newer settings. Automated tests and browser checks passed. |
| D080 | Retain owner/project-scoped same-tab recovery, and await a successful save before project navigation or sign-out. | Refresh recovery and blocked Storyboard navigation during a conflict passed in the production browser harness. Recovery copies are cleared on confirmed sign-out and other-owner copies are purged on account change. |

## F08 brainstorming and voice preview decisions

| ID | Decision | Reason and evidence |
|---|---|---|
| D081 | Extend existing job/outbox validators through `004-idea-assistant` and persist ordered messages, command receipt, pinned config/context and provider request-started attempt. | One active job and an atomic admission transaction prevent duplicate dispatch and stale draft mutation. Local `after` dispatch/replay/status recovery verified on MongoDB and in the production browser. Prior migration checksums preserved. |
| D082 | Use the existing Gemini structured transport with an English 3–5-idea response, bounded recent context and explicit Free Tier opt-in and daily cap. | Follow-up context was verified with a mocked transport; no live request was made. Invalid or uncertain results have safe persisted job states. Explicit S03 selection uses F07 autosave and CAS. |
| D083 | Publish only rights-approved existing voice samples tied to exact configured voice/model/settings, through A07 and an expiring owner-bound V05 grant. | Local fixture MP3 bytes, browser playback for both presets, disabled-sample feedback, expiry and foreign denial passed. Actual Indian English eligibility, audition and rights review remain owner gates; no preview generates speech. |
| D084 | Persist typed, bounded Gemini failure diagnostics in the existing F08 safe error field without retaining raw provider bodies or relaxing the request fence. | Read-only Atlas evidence showed two historical unknown outcomes with no saved status, while prior prototype reports confirmed 503 high demand. Exact F08 failure status is unrecoverable. Mocked 503/error-body, transport and validation regressions plus prototype tests passed. Explicit Gemini 3 candidate count was removed from the F08 payload in line with the documented one-candidate default. A new live attempt requires separate owner authorization. No migration, provider/model or usage-limit change. |
| D085 | Preserve the tested F08 integration and stop live attempts after the owner-approved direct Gemini control returned HTTP 503. | Both post-D084 application jobs hit the 30-second client deadline before response headers, with no suggestion result or assistant message. The isolated same-model Free Tier POST returned HTTP 503 in 1,852 ms even with a 120-second deadline and a tiny plain-text prompt. The diagnostic consumed the fifth existing daily reservation and was not retried. Successful mocked persistence and 503/timeout regressions passed. No confirmed parser, database or frontend defect; defer additional live testing to owner authorization after quota reset. |
| D086 | Allow an explicit server-side Groq GPT-OSS 120B alternative for F08 brainstorming only; Gemini remains the default and existing storyboard provider. | Owner confirmed the current Free Plan and quota; authenticated model metadata GET returned HTTP 200 active, no POST. Existing model/mode pinning, shared daily allowance, strict schema and single-attempt job fence remain effective across provider switches. The shared transport diagnostics and mocked Groq conversation/selection tests passed. Retain F08's 30-second deadline pending measured live brainstorming latency. Owner verification awaits the normal shared quota reset. |
| D087 | Treat Indian English as a preference and use Adam and Sarah as initial American English choices, subject to current eligibility and sample-use rights. | Owner confirmed voice metadata and no available Indian-accent premade match. The labels reflect the initial voices, while legacy preset IDs and the pipeline remain compatible. Migration 005 extends accent validation without rewriting existing records. Four real Sarah clips passed offline provenance, hash and decode checks. No Adam clip was found. Sarah's scheduled Default voice retirement requires an eligibility check before generation or reliance on future synthesis. |
| D088 | Select the owner-approved Indian English custom narrators Meera and Rohan for F08, superseding the Adam/Sarah selection in D087. | Owner confirmed Free Plan, voice metadata and auditioned Multilingual v2 samples. Local validation confirmed matching configuration and decodable MP3 bytes. Keep preset IDs and migrations stable and register the samples for private noncommercial testing. Local preview playback needs no synthesis API key. |
| D089 | Accept F08 on `dev` for the verified Groq brainstorming and private voice preview workflows. | Owner verified live GPT-OSS 120B suggestions, display, explicit selection and persisted conversation. Atlas migrations 004/005 and registration of the real Meera and Rohan samples succeeded. Both previews played and the saved voice preference survived refresh. Samples remain limited to private, noncommercial testing. Gemini live availability remains unresolved following the timeouts and direct HTTP 503 recorded in D085. |

## Pending F09 provider evaluation

| ID | Decision | Reason and evidence |
|---|---|---|
| D090 | Evaluate OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` first when F09 is authorized. Use only verified free models and choose the primary model after storyboard quality review. | The owner configured the key in ignored `.env.local` and designated the initial candidate. The key's presence is verified locally. Model access, free availability and quality are pending. Preserve Gemini and Groq, with no paid API calls or automatic fallback after an ambiguous outcome. F09 remains pending. |

## F09 storyboard generation and persistence

| ID | Decision | Reason and evidence |
|---|---|---|
| D091 | Evaluate the exact OpenRouter NVIDIA free endpoint in a server-only, one-use pilot. Keep primary model selection open. | Public endpoint metadata lists active status, zero pricing and forced tool calls. It does not list `response_format`. The adapter rechecks price and parameters, pins NVIDIA, applies zero price caps and disables fallback. The pilot permits one public 30-second brief scoped to one owner and project, without saved conversation. Mocked metadata, HTTP and malformed-output tests passed. Account quota, latency and creative quality await owner approval and live review. [Endpoint metadata](https://openrouter.ai/api/v1/models/nvidia/nemotron-3-ultra-550b-a55b%3Afree/endpoints) |
| D092 | Save a validated immutable candidate and release the planning slot atomically. Require explicit Apply with draft CAS and the reviewed content hash. | Reuses the F08 attempt journal and F07 draft repository. Migration 006 preserves 004 and 005, and the exact bounded Apply receipt references a separate checkpoint. A newer Idea is preserved, with a mismatched applied plan marked stale. Disposable-replica-set tests verified concurrency, replay, owner isolation and deletion. |
| D093 | Use a compact planner wire schema and the existing version-1 plan, semantic registry and phrase cue validator. | Auto-placement, short motion beats and registered labels avoid the prototype's geometry complexity. Offline fixtures verified all three duration bands, preview data, strict references and cue validity. Tutorial job and recovery patterns were adapted through VideoCraft code. Live factual and creative quality still require review. |
| D094 | Diagnose the Nemotron pilot at the response boundary and retain sanitized rejection details before considering a budget or schema change. | The one $0.00 run reached NVIDIA. Atlas confirms rejection in the OpenRouter adapter before storyboard validation. Its historical error merged response decoding, envelope validation and argument JSON parsing, with no retained body or reasoning split. The reported 4,200 tokens matched the output cap and `tool_calls` alone did not establish truncation. Future failures preserve bounded diagnostics and validated usage in the existing journal. The spent permit and request controls are preserved. |
| D095 | Leave the additional F09 pilot request unused and disable the pilot. Verify a supported reasoning control on the exact free route before another generation. | The retained OpenRouter log shows 4,128 reasoning tokens out of 4,200 completion tokens, leaving 72 for the tool call. Content retrieval returned 404 with I/O logging disabled, so the exact response rejection and tool-call count remain unrecoverable. The token split is enough to identify insufficient output room for the storyboard. The verified free allowance was 49 of 50, and VideoCraft's daily reservation was already used. Preserve the request settings, strict schema and existing usage controls. |
| D096 | Request 1,000 reasoning tokens through `provider.options.nvidia.reasoning_budget` for the next eligible Nemotron Ultra free pilot. | The exact OpenRouter model and NVIDIA documentation describe this passthrough. Keeping the 4,200 completion limit leaves a nominal 3,200 tokens for the unchanged tool payload. Offline fixture, timeout and attempt tests passed. Diagnostics distinguish requested budget from observed token usage. Confirm actual adherence and storyboard quality in a separately approved pilot. Preserve the current reservation and keep live generation disabled. |
| D097 | Defer the approved budgeted pilot until VideoCraft's UTC daily reservation resets. | December 22 preflight verified the public Water Cycle Test draft, 49 of 50 OpenRouter free requests left and the active zero-price NVIDIA endpoint. Atlas still recorded the day's one VideoCraft reservation. The earliest reset is December 23 at 00:00 UTC. No permit or generation was created, and the pilot remains disabled. |
| D098 | Keep the approved Nemotron pilot pending while Atlas is unreachable. | December 23 provider quota reset to 50/50 and the free NVIDIA route was active. Atlas returned a TLS internal alert, preventing verification of the application reservation and saved draft. No permit was issued or generation sent. Preserve the approval, disabled mode and existing admission and persistence checks. |
| D099 | Record the budgeted Nemotron pilot as a live validation failure and keep the pilot disabled. | After Atlas recovery, the single approved request returned HTTP 200 and one `tool_calls` choice at $0.00. Native usage confirmed 2,702 reasoning tokens against the 1,000-token request, with 4,200 completion tokens. The adapter rejected 162 bytes of invalid tool-argument JSON before storyboard validation. Atlas saved one failed attempt and no candidate. Verify the route's budget handling before considering any separately approved generation. |
| D100 | Evaluate GPT-6.1 Terra first through the pinned Google Vertex global route. Allow GPT-6.2 Sol only by explicit selection. | Both models appeared in the existing key's catalog and the exact routes advertised native strict JSON and reasoning controls. Use low reasoning effort and the existing engine validation, with a paid prompt focused on visual relationships and narration continuity. Preserve Groq, Gemini and Nemotron. No paid generation is authorized by the implementation. |
| D101 | Require paid opt-in, an owner/project-scoped one-use permit and approval of the exact request quote. Reserve conservatively against a shared $0.10 evaluation cap. | Terra's current estimate is $0.033677 and Sol's is $0.067350. Retain reservations after failed or ambiguous outcomes. Recheck endpoint pricing, strict JSON support and the existing $1 key cap before dispatch. Confirm no applicable BYOK credential before enabling. Disable fallback and keep the pilot off until a separately approved live evaluation. |
| D102 | Defer the owner-approved Terra request until the shared daily storyboard slot resets. | The owner confirmed no applicable BYOK and approved one request at $0.033677. Atlas, the public brief, the exact active route and pricing, the $1 key limit and the $0.10 remaining evaluation reserve passed preflight. The December 23 Nemotron job already reserved the daily slot. Earliest reset is December 24 at 00:00 UTC. No paid dispatch or reservation was made. |
| D103 | Give free and paid storyboard pilots independent one-request global UTC-day limits. Preserve the original free bucket and the separate cumulative paid reserve. | Supersedes D102's shared-slot prerequisite. Atlas and the single-dispatch evidence show that the approved Terra pilot used the December 23 paid slot while the already-used free bucket stayed identical. Failed and ambiguous paid attempts retain the full reservation. The existing per-owner minute limit and scoped one-use permit still apply. |
| D104 | Retain the failed Terra pilot and its $0.033677 reservation. Report bounded local validation diagnostics and leave paid generation disabled. | OpenRouter confirmed $0.010321 actual cost, Google Vertex global, no BYOK, and 1,813 completion tokens including 64 reasoning, with `stop` recorded in the response. The job failed after native JSON validation. Atlas saved one failed attempt and zero candidates. The original completion was unavailable through the content lookup, and the previous generic error prevents attributing the exact local rule or prompt contribution. Preserve the strict checks and request settings. Further generation needs separate owner approval. |
| D105 | Prepare one unchanged Terra evaluation for owner approval after the next paid UTC window opens. | Offline validation confirmed the redacted failure path, the Water Cycle Test fixture and the exact $0.033677 maximum estimate. The $0.010321 actual charge leaves the first $0.033677 reservation intact under the cumulative ledger. The next window begins December 24, 2026 at 00:00 UTC based on the saved December 23 reservation. Recheck live eligibility, pricing and key allowance before dispatch if approved. Keep disabled in the meantime. |
| D106 | Allow five free and five paid storyboard evaluations per UTC day in configured development. Use one per mode in production and for missing or invalid configuration. | Supersedes D103's uniform limit and D105's need to wait for a UTC reset in configured development. Reuse the existing bucket IDs and counts. The $0.10 cumulative reserve, $1 key cap, per-owner minute limit, scoped single-use permit, pinned provider and no-retry behavior continue to apply. The owner approved one additional Terra request on December 23 at the exact $0.033677 quote after verification. |
| D107 | Keep the strict scene-boundary validator and retain the second Terra rejection as offline evidence. | The single approved request cost $0.009626. The original output replayed through the validator and failed because Scene 2's second beat ended five frames after the scene. Atlas saved one failed attempt and no candidate. Both reservations remain against the $0.10 cap, leaving $0.032646, below the unchanged Terra quote. Paid mode is disabled. Further work on cue placement can be tested offline. |
| D108 | Guide the native planner to choose earlier meaningful phrases and budget each beat inside the estimated scene. Preserve exact phrase anchors and strict scene bounds. | Original Terra replay still rejects frame 215 against a scene end of 210. Estimates now use spoken-word proportions after pronunciation mapping and diagnostics show the beat and exact frame bounds. The measured path still uses decoded audio and alignment. Offline coverage spans all three storyboard targets and planner motion presets. The new request quote is $0.033993. |
| D109 | Retain the current holds until per-attempt, verified settlement is implemented and reviewed. | Release only the unused portion of a hold after uniquely matching a provider generation and terminal charge to its one-dispatch job. Settle once in the same transaction as the ledger update, retain ambiguous charges, and keep any spend lock sticky. Historical holds require an auditable backfill. The $0.10 cap and all current reservations are preserved. |
| D110 | Use per-attempt paid storyboard holds with explicit operator settlement and a persistent spend lock. | Migration 007 preserves earlier schema versions. Admission, attempt binding and settlement are transactional. Unique attempt and generation indexes prevent duplicate credit. Verification requires matching terminal OpenRouter metadata and keeps ambiguous holds fully reserved. The $0.10 cap, $1 key limit, daily slots and one-use permits still apply. |

## Development workflow

| ID | Decision | Reason and evidence |
|---|---|---|
| D111 | Use one chat per major milestone and update CURRENT_TASK.md at every handover or session end. | Start with the checkpoint and verify relevant code and records. Use focused tests during development and full relevant verification before acceptance. D055 governs full-stack work on dev. |
| D112 | Treat the two historical Terra entries as audit evidence and retain the later timing pilot's full hold. | The local settlement receipt and subsequent pilot preflight agree on $0.019947 committed after the two releases. The later pilot checked 007 readiness and recorded $0.053940 committed after its $0.033993 reservation. Require separate authorization for any live reconciliation. Offline tests verified rollback on the second write, concurrent duplicate protection and preservation of the later hold on replay. |
| D113 | Preserve the original Terra candidate and hold visual approval for owner review. | The offline preview verified narration, timing and all five anchors. The journey layout reverses the intended vertical direction of evaporation and rain. The water asset depicts vapor as a drop and does not respond to the collection activation. The production workspace reproduced the diagrams and preserved the saved candidate. Keep the response and preview as evaluation evidence. |
| D114 | Keep declared connector direction and asset identity. Improve planning guidance and make activation and short editorial text visible across subjects. | The saved plan placed destinations on the wrong side of the source and used a liquid icon for vapor. The renderer correctly followed those inputs. A shared pulse and highlight fix invisible activation. Balanced text fixes the clipped purpose lines. Offline comparison used the same candidate and timeline. Keep visual approval pending. |
| D115 | Keep the rejected Terra response as evidence. Restrict ProcessFlow guidance to label focus and reserve trace for vector connectors. | The final request completed once. Scene 4 targeted a component arrow with trace. Offline replay reproduced the rejection. Keep the $0.034809 hold pending separate settlement approval. The three-scene diagnostic is for visual review only. |
| D116 | Close F09 evaluation with functional verification complete and automatic visual quality acceptance pending. | Carry the visual review findings into final integration. Retain the latest hold until the owner approves verified settlement. F10 can use the existing Apply flow and P07 working draft contract offline after owner direction. Preserve the approved backlog and all validation and spending controls. |
| D117 | Record the verified Terra settlement and retain targeted repair guidance for future reliability work. | Fresh Atlas and provider checks confirmed $0.009941. The single settlement released $0.024868. Future guidance should share the engine's allowed actions, preserve stable IDs and valid scenes, and require full revalidation within the approved one-repair production limit. No new generation or implementation was authorized. |
| D118 | Edit the applied working copy through P07 and keep saved storyboard versions immutable. | Use the existing draft revision and hash. Allow incomplete phrase references only in a draft with validation issues. Keep engine validation strict. Compare conflicting copies before replacing a draft and preserve scene identities across edits and reordering. |
| D119 | Separate generation diagnostics from working draft validation. | Keep the failed generation's revision and diagnostic details accessible in a collapsed disclosure. Show current working draft issues directly. Defer sticky preview and beginner-friendly motion labels to final UI refinement. |

| D120 | Use S09 with a pinned source version and the existing content-job slot. | Keep the offline planner isolated from generation providers. Persist bounded conversation context and explicit candidate review. Require an approved Gemini integration before production AI revisions. |
| D121 | Record storyboard approval independently of preview preparation. | Bind the exact draft revision and hash to immutable content and story hashes. Freeze manual edits as a child version. Require explicit review for every new snapshot and retain visual inheritance only for identical story hashes. Use migration 008 to preserve earlier checksums. |

| D122 | Record F11 owner acceptance of scene and global revisions, restoration, approval persistence and reapproval. | Production free-form AI revisions remain pending. |
| D123 | Use migration 009 and private conditional R2 writes with verified recovery. | Keep uncertain storage reservations. Require signed, replay-protected Worker authorization and live session checks for every request. Retain the local voice catalog. Use conservative lifetime deployment ceilings until account quotas are verified. |
