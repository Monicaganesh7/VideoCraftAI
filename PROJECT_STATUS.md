# VideoCraft AI - Project status

P2.2 offline semantic visual engine implementation and three-topic review evidence are complete. P2.1 live technical verification completed with an explicitly approved review-only duration exception and temporary American English narrator. The 25.167-second solar MP4 is saved and independently verified. Production acceptance still requires the approved 27-30-second band, Indian English voice eligibility and premium visual quality. No further provider requests were made during the render recovery.


## Current stage

| Milestone | Status | Evidence |
|---|---|---|
| P0 Foundation | Accepted | Node/TypeScript, Zod contracts, local storage, approvals and deterministic fixture CLI; 12 tests |
| P1 Visual skeleton | Technical pass; original visual quality rejected | Archived water-cycle fixture MP4 and full decode; 17 tests |
| P1.1 / P1.2 Visual prototype | Functional visual engine accepted | Editorial layouts, bounded vectors, multiple-topic fixture reviews and motion cues; premium quality remained open |
| P2.0 Gemini | Integration validated | Saved real solar storyboard recovered offline; 35 tests |
| P2.1 Speech and local rendering | Live technical review complete | 330 credits across four requests, actual alignment and validated 25.167-second review MP4; 42 tests |
| P2.2 Semantic visual engine | Accepted for progression | 20 assets, four arrangements, three-topic previews and narrated comparison; 50 tests |
| P2.3 Live Gemini visual verification | Blocked by two HTTP 503 responses; both authorizations exhausted | Model access succeeded; no storyboard returned; 51 tests passed |
| P2 production acceptance | Pending | Indian English narrator, 27-30-second compliant output and premium visual review |
| P3 Quality and flexibility | Pending authorization | Longer samples, both voices, themes and revision reuse |
| P4 Recovery and findings | Pending authorization | Recovery, resource measurements and hosted feasibility |

## Historical milestone evidence

The overview and earlier evidence below were restored after discovering that a prior status update had dropped the historical sections. The P0 snapshot comes from the committed status, and the intervening summary is reconstructed from existing decision entries, archived run evidence and recorded session results. The subsequent P2.1 and P2.2 completion sections are preserved.

### P0 committed implementation evidence

Windows, Node.js 24.13.1, npm 11.8.0 and Git 2.47.1.windows.1. The approved PRD and pipeline design control this prototype. The P0 fixture command reads one of four bundled drafts, validates it and its references, assigns local identity, and writes `plan.json`, `plan-review.html` and `manifest.json` under `runs/<owner>/<project>/<version>/`. Explicit approval writes `approval.json`. The manifest records per-scene and stage state, attempt counts, timestamps, artifact hashes, dependency keys and fixture provenance.

| Command on Windows | Actual result |
|---|---|
| `npm.cmd install --ignore-scripts --no-audit --no-fund --fetch-retries=0` | Initial sandbox registry access failed with EACCES. Authorized retry installed 4 packages and produced the lockfile. |
| `npm.cmd ci --offline --ignore-scripts --no-audit --no-fund` | Initial local npm cache access failed with EPERM. Authorized offline retry installed the 4 locked packages. |
| `npm.cmd ls --depth=1` | Zod 3.25.76, TypeScript 5.9.3, Node types 24.10.1 and transitive undici-types 7.16.0 |
| `npm.cmd run typecheck` | Exit 0, zero diagnostics after clean install |
| `npm.cmd test` | 12 passed, 0 failed, 0 skipped. Includes independent-root CLI runs, identical plan/review bytes, stable repeat manifests, valid and stale approval commands, corrupted content and ownership, path traversal, junction and concurrent lock rejection. |
| `npm.cmd run pipeline -- preflight --fixture` | Exit 0, writable local output, 185219510272 bytes free at check time, 0 provider calls |
| `npm.cmd run pipeline -- plan --fixture <name>` | All four names below exited 0 in awaiting-approval. A repeat api-flow run reported the same ID and plan hash. |
| `git check-ignore` | Verified runs, .env, .env.local, dependencies, private notes and sample MP4 are ignored |

| Fixture | Scenes | Version directory under runs/local/<fixture>/ |
|---|---:|---|
| api-flow | 2 | v-53a60e0a69bd080827759e184fee715f3af30949 |
| water-cycle | 3 | v-6ad61db856c9225ff86e6fa6523e5444165fd3b6 |
| small-habits | 2 | v-df59eaae357f66dce58df7cae30cc076285372cf |
| first-page | 2 | v-efc49c97311dfc5772b0bb81bdba245fc8d49cc8 |

### P0 committed verification commands

From the repository root with the pinned Node version, run the commands below. The first command can use the npm registry on a fresh machine. An environment file is optional. Use the default ignored `runs/` directory or set `VIDEOCRAFT_RUNS_DIR` to a trusted local output directory with an existing parent.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run typecheck
npm.cmd test
npm.cmd run pipeline -- preflight --fixture
npm.cmd run pipeline -- plan --fixture api-flow
```

Open the HTML and JSON in the reported run directory. Inspect each scene, its narration and cues. Rerun the plan command and compare the printed hash. If you approve this exact storyboard, use the run and plan hash you reviewed:

```powershell
npm.cmd run pipeline -- approve --run <owner/project/version> --plan-hash <reviewed-hash> --actor local
```

The approval command records a local operator assertion. The test suite exercises it in disposable directories. The four saved demonstration runs await human review.

### P1 through P2.0

- P1: Node 24.13.1, React 19.1.0, Remotion 4.0.409. The approved water-cycle fixture produced a silent 14-second portrait H.264 MP4, 420 frames, 210236 bytes. Full decode passed and 17 tests passed. Path: runs/local/water-cycle/v-6ad61db856c9225ff86e6fa6523e5444165fd3b6/output.mp4. Owner rejected initial visual quality.
- P1.1: separately versioned Water Atlas and Inside an API Call illustrations; 22 tests passed. P1.2 added portrait editorial layouts, gradient tokens, phrase-driven flow, stagger and focus, and visual-only wipes. Owner accepted the functional foundation.
- P2.0: real Gemini solar storyboard from runs/local/solar-panel/gemini-p20-r3/gemini-response-2.json. Provider-reported 4662 tokens; first request outcome unknown. Offline normalization removed verified redundant landmarks, supplied missing style defaults and preserved unambiguous group relationships with 49 audited revisions. Saved original response preserved. Validated four scenes and five beats, 29 estimated seconds, 14 stills, 35 tests. Original recovery run local/solar-panel/v-6e6231a0862607d879ac1f054f95d67818c2cf1a; manual factual correction produced the separately approved revision noted below.
- P2.1 offline: Windows speech word-clip test, measured mock boundaries, H.264/AAC 1080 x 1920 at 30 FPS, 71.133 seconds, 5248387 bytes, 41 tests. Saved output runs/local/solar-panel-offline-test/video-f3aecd285542f11d7dfdd545052ef6339eceed7a/output.mp4. This was approved as functional engineering evidence only.


## P2.1 live technical review completion - 2026-12-20

Owner approved Sarah (the configured American English premade voice) for this one technical test, preserving the Indian English product requirement. Account preflight verified Free Tier, 10,000 credits initially available, disabled overage, Multilingual v2 TTS support and cost factor 1. All four approved scene requests completed using 413 input characters. Workspace analytics reported 330 credits and four requests; the subscription counter had not yet reflected the usage at the first post-generation check. No subscription upgrade or paid overage was authorized. No additional speech or Gemini calls were made during recovery.

The decoded narration was 25.167 seconds on a 755-frame timeline and fell below the approved 27-30-second production acceptance band. Owner explicitly authorized rendering the same speech for technical review only. Added explicit --cached-only and --review-outside-target execution flags. This mode blocks new requests before journaling, preserves original audio and labels QA as out-of-band-review-only. The normal live production duration gate remains intact.

The interrupted rendering had already completed at 2026-12-19 16:05:28 UTC. Existing output directory: `runs/local/solar-panel/video-9dec0bea4bec2a49ea038397148e31fa756ca030/`. No rerender was necessary. Source approval: `local/solar-panel/v-d8c7e16ca96283d7c68c09fd2a0a45d5a639b9a4`, plan hash `ad1ce79890b357b14e97c07431c84c9f4fac0c48761db001b0ddf0e51a0abf20`. Production dependency key `9dec0bea4bec2a49ea038397148e31fa756ca030be288edf3a9f099dead75a8e`.

| Actual verification | Result |
|---|---|
| MP4 | output.mp4; 2,375,138 bytes; H.264, 1080 x 1920, 30 FPS, 755 frames, video duration 25.166667 s; AAC stereo 48 kHz, 25.194667 s container/audio duration |
| Render | Archived QA elapsed 117.201 s, decoded true, inTargetBand false, out-of-band-review-only |
| Manifest and cache | All 17 artifact hashes, approved plan, four raw response/audio/alignment hashes and engine fingerprint independently verified |
| Timeline and captions | Recompiled identical to saved artifacts; 62 word intervals, 15 caption phrases, five phrase-driven beats; scene boundaries 0, 140, 294, 470, 755 |
| Full media decode | FFprobe stream/format inspection passed; FFmpeg full video/audio decode exit 0 |
| Audio checks | Final PCM peak -4.23 dBFS, RMS -19.44 dBFS, zero clipped samples. Sample waveform correlation 0.994-0.998 across four scenes; offsets 42.68-42.99 ms, consistent with small encoding/decoder timing offset and no material accumulated drift. Subjective naturalness and pronunciation require human playback review. |
| Representative frames | Four PNGs inspected at portrait thumbnail size; readable sampled titles/captions, no observed clipping or caption overlap; sparse illustrations and missing inverter depiction still require mandatory refinement |
| TypeScript / regression suite | npm.cmd run typecheck exit 0; npm.cmd test 42 passed, 0 failed, 0 skipped, including cache-only gate and no new request journal regression |
| Provider usage | Prior run 330 credits, four requests; recovery 0 further requests and zero regenerated scenes |

Replay the saved production using the explicitly approved review exception only:

```powershell
npm.cmd run pipeline -- generate --run local/solar-panel/v-d8c7e16ca96283d7c68c09fd2a0a45d5a639b9a4 --cached-only --review-outside-target
```

Next checkpoint: owner review of the completed technical MP4, then a focused premium-visual refinement milestone using saved speech. Indian English voice eligibility and compliant production duration remain release blockers; any new narration or Gemini generation requires separate authorization.

## P2.2 premium visual generation engine

Implemented a developer-owned semantic illustration catalog after diagnosing the original Gemini output: primitives and generic ProcessFlow nodes lacked recognizable detail; low-level coordinate planning shifted design work to Gemini; motion lacked explicit relationships; labels and captions were undersized and portrait placement inconsistent. No tutorial source copied. No new dependency, provider call, commit or push.

Added 20 trusted React/SVG assets (sun, cloud, water, landscape, house, solar panel, battery, light bulb, computer, smartphone, server, database, person, atom, particle, inverter, book, clock, semiconductor, photon). Optional palette token, rotation, opacity, bounded explicit placement, label, device display and activation state; automatic hero, pair, journey and detail arrangements for 1-3 subjects, up to six validated connectors. Semantic art and custom vector primitives compose in one scene; dynamic surfaces support bounded token strokes and hollow outlines. Added deterministic trace and activate motion presets linked to existing cue compilation. Connector labels select alternate offsets to avoid crowding subject labels. Editorial art fills a larger safe region, labels wrap on word boundaries, and caption typography is larger with existing highlighted timing. These are deliberate original illustrations and generic layout rules.

Gemini provider schema stays flat and compact, extending kinds, catalog and semantic fields without adding large conditional unions. Prompt directs subjects, relationships, layout and semantic states, retaining geometry fallback and strict local Zod/normalization. Packed semantic coordinates decode locally. Fresh provider acceptance and quality remain unverified.

### Final offline review evidence

The solar visual comparison is separately versioned at local/solar-panel/v-4c4bc58014a18b3181095a34b880a4ab6565803f (hash cac98dc4f9751d509422bbffc362f49b2cd999ecfb4ee5c43a4bacffa3f58b28). Its source is the approved P2.1 narration; visual review fixture is offline-authored, not a fresh Gemini response. The comparison-only approval actor is offline-visual-review. Normal live speech explicitly rejects such review versions; cached-only mode forbids new requests. All four speech MP3s and word intervals are byte-identical to the P2.1 production. Scene boundaries unchanged: 0, 140, 294, 470, 755 frames. Eight phrase-driven beats, 15 captions, highlighted preset.

| Evidence | Path / result |
|---|---|
| Before MP4 | runs/local/solar-panel/video-9dec0bea4bec2a49ea038397148e31fa756ca030/output.mp4 |
| After MP4 | runs/local/solar-panel/video-53d287195add2065941297d6612d414d3f52fa7c/output.mp4 |
| Before/after montage | runs/p22-solar-before-after.jpg |
| Solar final AC state | runs/p22-solar-ac.png (24.3 s, extracted from final MP4) |
| API stills | runs/local/api-premium/review-b806dffed6c6554062b9487da2606974b99ba688/preview-frames/ ; runs/p22-api-stills.jpg |
| Habit stills | runs/local/habit-premium/review-7417acee7dd750e0d8bae3f1a32fc1a18aecfc70/preview-frames/ ; runs/p22-habit-stills.jpg |
| Final media | H.264 + AAC, 1080 x 1920, 30 FPS, 755 frames, 25.166667 s video / 25.194667 s audio, 6,873,537 bytes; render elapsed 178.159 s |
| Integrity | Full stream decode passed, 17 verified artifact hashes, recomputed engine/timeline matched, zero regenerated clips |
| Tests | TypeScript exit 0; npm.cmd test 50 passed, 0 failed/skipped (42 prior + eight new), including all assets, contracts, layout, label collision, cue behavior, packed geometry and cached-only enforcement |

Inspected final 10 representative scene frames, plus late solar and API states. Solar has recognizable cell panel, photon/atom, charge separation schematic and labeled inverter-to-house sequence with illuminated windows. API uses reusable client/server/database/phone objects and returns illustrative 08:42. Everyday habit uses book, clock and reader without topic-specific renderer branches. Improved visual hierarchy, caption readability and object continuity. Some diagrams remain stylized, layouts repeat patterns and artwork is not production-quality acceptance evidence until owner playback review. Label layout is heuristic, limited to three semantic subjects; compound illustrations still require dynamic primitives and occasional reviewed manual placement. No claim of fresh AI visual planning or Indian English narrator acceptance. The approved production band remains 27-30 s; comparison remains out-of-band-review-only.

### Reproduce local comparisons

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run pipeline -- premium-review --run local/solar-panel/v-d8c7e16ca96283d7c68c09fd2a0a45d5a639b9a4 --render
npm.cmd run pipeline -- stills --fixture api-premium
npm.cmd run pipeline -- stills --fixture habit-premium
```

Recommended next checkpoint: manual before/after playback review, then explicitly authorize a small Gemini-only test using a distinct topic and the updated catalog/schema. Verify model access/free quota, budget one initial request with at most one authorized corrective request, preserve raw response and normalization audit, validate locally, render stills and inspect semantic object choices, relationships, geometry and visual storytelling before any speech. New narration requires separate authorization. No fresh live test executed here.

## P2.2 interruption recovery verification

The final reviewed artifact set was already completed before interruption; no implementation or rendering was repeated. Independently verified all 17 final manifest hashes, the approved comparison plan, recomputed timeline and current engine fingerprint. Four cached speech clips are byte-identical to P2.1; word timing and frame boundaries are unchanged; eight beats and 15 captions. FFprobe and full H.264/AAC decode passed again. Both API and habit preview directories contain nine PNGs, and the montage evidence for all three topics was reinspected. npm.cmd run typecheck exited 0 and npm.cmd test exited 0 (50 passed, 0 failed, 0 skipped). Generated media and credential file remain ignored. No provider calls or dependencies added. Offline deliverables complete; human visual acceptance and controlled live Gemini visual-planning verification remain pending.

## P2.3 live Gemini verification - noise-cancelling headphones

P2.2 accepted for progression by owner. Authorized one generation request only. Existing Gemini 3.8 Flash configuration used; model discovery succeeded. Added explicit single-attempt CLI mode, retained prior journals and normal two-attempt behavior for other authorized workflows, and added a non-speech silent-review render mode for validated Gemini plans without implying storyboard approval. Fixed malformed range punctuation in the existing prompt and supplied the owner-specified learning requirements as notes, with no authored visual instructions.

Command: npm.cmd run pipeline -- gemini --topic "How noise-cancelling headphones work" --notes "Explain how external sound is detected, how an opposing sound wave is generated, and how destructive interference reduces unwanted noise." --single-attempt --confirm-free-tier

Actual: one model metadata GET passed; one generation POST returned HTTP 503 (high demand) after 1819 ms. No storyboard or usage/token metadata returned. Journal and redacted failure evidence: runs/local/topic-a62cae0fa14a048aed75a0a8f73b9204/gemini-p20-r3/gemini-report.json; gemini-request-1.json and gemini-model.json preserved. No retry, no additional Gemini generation, no ElevenLabs request. No fresh storyboard, screenshots, video, validation outcome or automatic visual quality result available due to provider failure. The silent-review render path is implemented/typechecked but not exercised on this failed experiment.

TypeScript passed; npm.cmd test 51 passed, 0 failed, 0 skipped, including a mocked single-attempt invalid response that rejects any automatic correction. No dependencies added; git diff --check passed (line ending notices only). Next checkpoint: separate explicit authorization for a new attempt when model demand subsides; preserve the exhausted journal. No major engine redesign undertaken.

## P2.3 final authorized retry

The owner authorized exactly one additional request, for the identical headphone topic and learning requirements. Used the existing journal and --retry-unknown-outcome flag. The second and final POST returned HTTP 503 high demand after 2565 ms. Request record gemini-request-2.json and redacted report gemini-attempt-2-failure.json are preserved under runs/local/topic-a62cae0fa14a048aed75a0a8f73b9204/gemini-p20-r3/. Original failure report unchanged. Two total generation attempts, no automatic retries, no returned storyboard or usage metadata, no ElevenLabs calls, no MP4 or preview from this experiment. No implementation changes; previous 51 passing tests and TypeScript pass remain the last verification. Stop as instructed; P2.3 remains blocked by provider availability.

## P2.3 Groq experimental verification — noise-cancelling headphones

Owner authorized one Groq generation request, Free Tier only, after two Gemini HTTP 503 failures. Explicit experimental CLI uses the same creative prompt, compact storyboard JSON schema (best-effort structured output), existing audited normalization and strict local validation. Gemini stays the existing provider; no fallback or dependencies added. The existing .env* ignore rule covers .env.groq (git check-ignore confirmed). Groq's published Free Plan lists GPT-OSS 120B at 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD (https://console.groq.com/docs/rate-limits). Model metadata GET confirmed openai/gpt-oss-120b active; account billing tier and precise remaining quota are not independently exposed by this endpoint. Used the owner-designated Free Tier key, with no purchase or upgrade initiated.

Command: npm.cmd run pipeline -- groq --topic "How noise-cancelling headphones work" --notes "Explain how external sound is detected, how an opposing sound wave is generated, and how destructive interference reduces unwanted noise." --confirm-free-tier

Actual: one model metadata GET and one successful generation POST. Usage: 1,838 prompt tokens, 1,612 completion tokens (including 235 reasoning tokens), total 3,450. Original response and request records retained in runs/local/groq-topic-a62cae0fa14a048aed75a0a8f73b9204/groq-p23/ (groq-response.json, groq-request.json, groq-model.json, groq-report.json). Three vector scenes of nine seconds each; initial strict validation failed at three motion beats (unsupported fade/direction/distance fields) and scene one's vector visual (extraneous component). Independent inspection also found all three cue block IDs and exact phrases do not match their narration, the final connector references another connector, and final detail arrangement has three semantic subjects. Visual storytelling is limited: person labeled headphones, particle and photon substituted for sound waves; no actual waveforms or depiction of phase cancellation. Narration is brief and imprecise about the microphone converting sound and phase inversion. These are substantive automatic generation failures. No manual creative edits, no approved or validated storyboard, no rendered silent MP4 or screenshots. No further Groq, Gemini or ElevenLabs requests. P2.3 remains blocked on automatic visual plan quality.

Verification: npm.cmd run typecheck exit 0; npm.cmd test 53 passed, 0 failed/skipped (51 existing + 2 Groq adapter/journal tests); git diff --check exit 0 (line-ending notices only). New Groq provider and pipeline files, CLI, manifest/artifact contract, shared Gemini prompt/schema/validation exports, and generalized provider silent-review/stills routing. Existing generated media preserved. Next checkpoint: review the saved failure and agree on a provider/planning strategy before authorizing new generation. No major visual-engine redesign and no commit/push.

## Full-stack feature backlog

F00 preserves the completed local prototype engineering capabilities and historical evidence above. Progression to application development is authorized; fresh automatic premium visual planning, verified Indian English voices, compliant 30/60/90-second production durations, revision/recovery evidence and hosted rendering feasibility remain production acceptance gates.

| Feature | Status |
|---|---|
| F00 — Core video generation prototype | Functional local foundation verified; production refinements and acceptance gates pending |
| F01 — Next.js application foundation and design system | Completed, reviewed and pushed (owner confirmed) |
| F02 — MongoDB configuration and database schemas | Completed; Atlas verified by owner |
| F03 — Better Auth and invitation-based registration backend | Complete and Atlas verified |
| F04 — Authentication UI and protected routes | Complete. Owner confirmed Atlas-backed registration reached the dashboard. |
| F05 — Project management APIs | Complete on dev. Owner confirmed Atlas migration 003-project-cleanup applied. |
| F06 — Dashboard and My Videos library | Complete on dev. Owner verified creation, persistence, search, rename and deletion against Atlas. |
| F07 — Idea draft API and autosave | In progress on dev |
| F08 — Creation workspace, AI brainstorming and voice previews | Planned |
| F09 — Storyboard generation and persistence | Planned |
| F10 — Storyboard review and manual scene editing | Planned |
| F11 — AI revisions, version management and storyboard approval | Planned |
| F12 — Private R2 storage and media access | Planned |
| F13 — Inngest background job orchestration | Planned |
| F14 — Video production and hosted rendering integration | Planned |
| F15 — Interactive preview, final approval and MP4 download | Planned |
| F16 — Caption editing, presets, themes and selective regeneration | Planned |
| F17 — Profile and settings | Planned |
| F18 — Instagram connection | Planned |
| F19 — AI publishing assistant and immediate publishing | Planned |
| F20 — Automated scheduling and scheduled posts | Planned |
| F21 — Premium animated homepage and responsive polish | Planned |
| F22 — Final QA, security testing and deployment | Planned |

### F01 implementation evidence

Implemented on the owner-selected dev branch. Reviewed the finalized product, pipeline, system, database and API design baselines and approved Stitch references. The accessible NamasteVideo tutorial archive's web package, root layout, global stylesheet and Next configuration were inspected for relevant foundation patterns. Adapted local font packaging, shared root layout, route grouping and explicit type-generation scripts to our own design and existing single-package repository.

- Pinned Next.js 16.5.3 (App Router), @fontsource-variable/inter 5.3.2, @fontsource-variable/space-grotesk 5.3.1 and lucide-react 1.94.0; existing React/React DOM 19.1.0, Remotion 4.0.409, Zod 3.25.76, Node 24.13.1 and TypeScript 5.9.3 retained. Updated npm lockfile.
- Root app/ routes and web/ui/ reusable presentation components; separate tsconfig.web.json for Next bundler settings. Existing src/, fixtures, CLI, and regression tests are unchanged. web/README.md explains future server-only services/repositories and API boundaries.
- Midnight Plum/Citron tokens, local Space Grotesk/Inter, consistent buttons, input/choice states, cards, empty states, skip link, visible keyboard focus and reduced-motion support. Responsive shared sidebar and four-step project workspace. Base homepage uses approved Stitch concept artwork, with advanced animation and showcase deferred to F21.
- Initial routes: /, /sign-in, /sign-up, /dashboard, /dashboard/videos, /dashboard/scheduled, /settings, /settings/instagram, /projects/new and /projects/preview/{idea,storyboard,video,publish}. Unknown project IDs return not-found. Workspace inputs are temporary, generation disabled and voice eligibility unverified; auth pages explain upcoming account access. There is no real project data or simulated progress. Dashboard/project/settings responses request private, no-store; session protection belongs to F04.
- Verification: npm.cmd test 53 passed, 0 failed/skipped; npm.cmd run typecheck covers original pipeline and generated Next types; npm.cmd run build compiled, typechecked and generated static/dynamic routes. Browser smoke tested production Edge at 1440×900 and 390×844: desktop navigation, local radio selection, disabled generation, workspace steps, unknown project path, settings/auth shells, mobile menu and navigation, loaded fonts and no horizontal overflow. Dashboard response Cache-Control: private, no-store. Six representative screenshots in runs/f01-smoke/.
- Local review: npm.cmd run dev, then http://127.0.0.1:3000/ (dashboard at /dashboard, creation shell at /projects/new). For production, npm.cmd run build then npm.cmd run start. Prototype CLI scripts continue to work independently.
- No database, authentication, storage, job, publishing or AI integration implemented in F01. No live provider requests, added paid services, commit, push or merge. Application features F02–F22 remain planned. Ready for F02 after owner review; F00 production gates remain open.

## F02 — MongoDB foundation (2026-12-21)

F01 was reviewed and pushed by the owner. F02 implemented on dev using the finalized Database Design sections 2, 4, 5, 7, 9 and 13, aligned with API and System Design. Inspected only the tutorial's db/config, client, schema/setup references, operator script and relevant database tests for connection reuse, migration verification and replica-set testing patterns. No authentication or application API/UI behavior introduced.

### Implemented persistence foundation

- Native MongoDB driver 7.7.0, server-only 0.0.1, zod-to-json-schema 3.25.1 (derive the strict structural engine document validator from existing Zod 3), dev-only mongodb-memory-server 11.3.0. Existing Node, Next, React, TypeScript, Remotion and Zod versions retained.
- src/db/config.ts and client.ts: validated explicit database configuration, bounded lazy reusable client/pool (maximum 10 connections per warm runtime), sanitized diagnostics, transaction helper with primary/snapshot/majority. Separate runtime and migration URI files, both ignored. Builds do not require DB credentials.
- src/db/records.ts and schema.ts: strict BSON and Zod validation for eight initial collections: internalAccess, preferences, projects, drafts, conversations, commands, rateLimitBuckets, schemaMigrations. Twelve named indexes plus built-in _id indexes, including partial unique email/invitation/user relationships, owner/project uniqueness, project cursor order, receipt idempotency, rate-window uniqueness/TTL and migration identity. Optional dashboard flag indexes are deferred until measured need. No Better Auth-managed collections, message/storyboard/video versions, production jobs/assets or publishing collections created ahead of their milestones.
- BSON Date, Int32 revisions, Long counters/fences, 256 KiB record and 32 KiB receipt bounds, versioned canonical draft hash. Separate application InputConfig accepts incomplete draft strings, maps interesting_facts and clean_light to the engine, and reuses src/contracts/plan.ts draftSchema and planSchema to validate exact content, scene/visual/cue/source references; application identity is stored in the owning record. MongoDB checks structural nested shapes and BSON types; Zod checks semantic invariants and exact hashes at repository boundaries. No prototype artifact import.
- src/db/repositories.ts: owner-scoped project list/read, live-parent draft read, preference CAS, transactional initial project/draft/conversation/receipt primitives, atomic live-parent-fenced draft CAS with revision mirror and content fence; no public command handlers. Future domain services must supply session-derived owner, validate command permissions and enforce full business rules. Access lookup only; no invitation redemption, account creation, auth routes or session implementation.
- src/db/migrations.ts: named checksummed 001-foundation migration, exclusive lease/fence and progress checkpoint, transaction topology check, resumable idempotent DDL, strict validator and named index verification, refuses changed checksum/drift, never removes data or conflicting index. Future schema changes require new reviewed migration definitions. Duplicate unique data fails index creation without mutation. scripts/db-setup.ts is explicitly operator-run; scripts/db-check.ts is a read-only runtime connectivity/transaction/checkpoint check.

### Actual verification

| Check | Result |
|---|---|
| npm.cmd test | 53 passed, 0 failed/skipped; existing prototype suite unchanged |
| npm.cmd run test:db | 11 passed, 0 failed/skipped (7 real replica-set integration and 4 contract/config tests) |
| Local database | MongoDB 8.0.12 single-node loopback replica set, disposable database; binary cached under ignored runs/mongodb-binaries |
| Integration evidence | Initial schemas/index metadata, repeat initialization preserving records, unique/partial indexes and TTL options, strict BSON/nested validation/size, pool reuse/reconnect, operator and runtime CLI, owner isolation, tombstone denial, CAS race, transaction rollback, migration checksum, lease recovery and index drift rejection |
| npm.cmd run typecheck | Passed both pipeline/scripts/tests and Next.js types |
| npm.cmd run build | Exit 0; original application routes built without database configuration |
| npm.cmd run db:setup / db:check (no configuration) | Exit 1 intentionally, redacted DB_CONFIG_MISSING; no remote attempt |
| git diff --check | Passed; line-ending notices only |

No Atlas credentials or cluster were present. Local replica-set verification entirely complete; Atlas account permissions, MongoDB deployment and migration on the actual Free cluster remain unverified. No real private application data created, no paid service, AI generation, commit, push or merge. F03 awaits owner review and configured database.

### Owner setup and manual verification

1. In MongoDB Atlas, create or select a Free (M0) development cluster and confirm Free tier before proceeding. Avoid paid add-ons. Add only your current public IP to the project access list. See https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/ and https://www.mongodb.com/docs/atlas/driver-connection/.
2. Create separate database users scoped to videocraft_dev. Runtime role needs find/insert/update/remove on application collections; migration operator needs find/insert/update plus createCollection/createIndex/listCollections/listIndexes on the application database. Configure custom or specific privileges via Atlas; no runtime bypassDocumentValidation. Use the driver connection strings with correctly URL-encoded password characters. See https://www.mongodb.com/docs/atlas/security-add-mongodb-roles/ and https://www.mongodb.com/docs/atlas/security-add-mongodb-users/.
3. In the repository root, create ignored .env.local containing MONGODB_URI=<runtime driver URI> and MONGODB_DATABASE=videocraft_dev. Separately create ignored .env.db-migration containing MONGODB_MIGRATION_URI=<operator driver URI> and MONGODB_DATABASE=videocraft_dev. Keep migration credentials outside Next.js automatic environment loading; do not share real URIs.
4. Run npm.cmd run db:setup twice. First run should report completed and transactionRead passed; second should report verified and transactionRead passed. Run npm.cmd run db:check to verify runtime credentials can read the completed checkpoint in a transaction. Confirm the eight collections and initial named indexes in Atlas. No app account is created until F03.
5. Run npm.cmd run test:db for isolated local tests; they use the cached or downloaded 8.0.12 binary and never connect to Atlas.

### F02 interruption recovery

Collected the completed final verification sessions: npm.cmd run test:db exited 0 (11 passed, 0 failed/skipped, including both database CLIs) and npm.cmd run typecheck exited 0. The preceding final Next.js production build and 53-test pipeline regression run also exited 0. Confirmed dev branch, expected uncommitted F02 files and git diff --check success. No configured .env.local or .env.db-migration exists yet; the only outstanding prerequisite is the owner-provided Free Atlas configuration above. No implementation or live database provisioning repeated.

### F02 Atlas verification (owner confirmed)

Owner verified the configured free MongoDB Atlas deployment. Initial SRV connection returned ECONNREFUSED; switching to the Atlas-provided Legacy (standard mongodb://) connection URI resolved connectivity. Distinct runtime and operator credentials are stored in the ignored .env.local and .env.db-migration files. Owner reports db:setup completed migration 001-foundation and created all eight collections; db:check reported status ok. Both transaction checks passed. F02 is accepted for progression to F03. No credentials reproduced here.

## F03 — Better Auth, account admission and session backend

Implemented on dev using the finalized System Design section 4, API A01–A04 and Database Design sections 5.1, 7, 9 and 13. Inspected tutorial engine/config, setup, runtime and throttle patterns; adapted them to the required invitation registration and current VideoCraft database. UI and protected page routing remain F04.

- Pinned Better Auth 1.7.31, using its matching bundled MongoDB adapter. Direct installation of the older tutorial package/adapter and then separate newer adapter hit npm peer constraints (adapter utility and Zod 4). Installing the matched Better Auth package with its own pinned adapter and nested Zod 4 resolved both; root Zod 3.25.76, engine contracts and F02 migration checksum preserved. No force/legacy-peer-deps.
- src/auth/config.ts, engine.ts, setup.ts: server-only lazy Better Auth, supported email/password hashing and MongoDB adapter, exact trusted origin, HTTPS in production, HttpOnly/SameSite=Lax secure cookies, seven-day maximum database-backed session (no automatic refresh or cookie cache), telemetry/raw logs disabled. Existing .env.local now contains a generated random auth secret and exact loopback development origin, with values withheld. Only placeholder config in tracked .env.example.
- src/auth/admission.ts: verified-email operator invitation with random 256-bit secret, one-way hash, expiry and atomic claim; request-local signup engine disables auto login and binds generated Better Auth user ID to the exact claim. The main engine blocks native signup. Verify exact user/email/credential account before transactional consumption, activation and initial preferences. Uncertain claims remain blocked after expiry; explicit operator reconciliation of exact account or proven no account is required. Disabled admission denies private requests and revokes existing sessions transactionally.
- src/auth/throttle.ts: shared MongoDB rate-limit reservations, atomic email/IP buckets, 5 failed attempts per normalized email and 30 per IP per 15 minutes for registration and login separately, HMAC subject hashes. Successful attempts release reservations; ambiguous failures retain them. Without a configured trusted proxy, one conservative shared IP bucket prevents spoofed forwarded-header bypass.
- src/auth/http.ts, runtime.ts and app/api/session/: A01 POST sign-up, A02 POST sign-in, A03 GET session and A04 POST sign-out. Strict JSON/size/Origin checks; generic errors and request IDs, private/no-store, allowlisted SessionView and forwarded Set-Cookie only. No native /api/auth catchall, public password reset, token in JSON or frontend auth UI. Server requireOwner derives identity from admitted session; requireAdmittedOwner rechecks persisted owner for future worker use. Disabled capabilities remain false until integrated.
- Generalized F02 leased/checksummed migration runner without changing 001-foundation definitions/checksum. Operator 002-auth derives user, session, account and verification indexes from the supported pinned Better Auth schema. Adapter request-triggered migration is disabled. Initial application validators remain strict; Better Auth owns its own collections. auth:setup uses separate operator DB credentials; auth:check and auth:operator use scoped runtime credential for reads and admission data changes. Operator CLI writes issuance plaintext only to an exclusive ignored private delivery file, never logs or returns it in API. Invitation issuance/disable/reconciliation require explicit operator action.
- Preference defaults use approved Asia/Kolkata scheduling fallback and Indian English female preset preference; availability remains unverified. No F04 pages/protected routes, F17 preferences API, or job/publishing cancellation workflow implemented ahead of their milestones.

### Verification results

| Check | Actual result |
|---|---|
| npm.cmd run test:auth | 7 passed, 0 failed/skipped; real local MongoDB 8.0.12 replica set, including migration/indexes, invitation hash and expiry, simultaneous registration, exact claim recovery, unrelated account denial, native signup rejection, secure cookies, seven-day expiry, disabled access, logout revocation and email/IP limits |
| npm.cmd run test:db | 11 passed, 0 failed/skipped; 001-foundation and repository/transaction checks preserved |
| npm.cmd test | 53 passed, 0 failed/skipped |
| npm.cmd run typecheck | Exit 0 |
| npm.cmd run build | Exit 0; existing routes and four dynamic Node.js session endpoints |
| Production HTTP smoke | Built Next.js server on loopback port 3072 with disposable isolated MongoDB; signup 201, session 200, sign-out 204, revoked session 401, sign-in 200, cross-origin 403, native auth bypass 404; no-store confirmed. Script in ignored runs/f03-http-smoke.mjs. |
| Actual configured Atlas Free database | npm.cmd run auth:setup completed 002-auth; npm.cmd run auth:check status ok; second auth:setup verified existing collections/indexes; enhanced runtime check collectionRead passed against all four Better Auth collections. No private account or invitation created remotely. |
| git diff --check | Passed (line-ending notices only) |

### Local operator review

The actual Atlas auth migration and runtime connectivity checks passed, so no further database setup is required for F04. Run npm.cmd run auth:check if needed. For a real approved email, after verifying the owner out of band, run:

```powershell
npm.cmd run auth:operator -- invite --email "your-verified-email@example.com" --verified
```

The command prints the ignored delivery file path and 24-hour expiry, not the invitation secret. Deliver its contents privately to the verified owner; no invitation was issued by this milestone. For disabling, use auth:operator -- disable --email <verified-email>. After a failed uncertain registration has stopped and claim expires, explicitly verify exact owner then use reconcile-activate or reconcile-release with --verified --confirmed-stopped; reconciliation never attaches an unrelated account. Use npm.cmd run dev at the configured http://127.0.0.1:3000 origin. Authentication UI will submit the four session API routes in F04. Hosted HTTPS origin and production secret management remain deployment tasks; actual user account signup/login on Atlas is awaiting owner testing, not inferred from local tests.

F03 backend implementation and Atlas schema verification complete; ready for owner review and F04. No paid API usage, AI request, real user creation, commit, push or merge.

## F04 — Authentication UI and protected routes

The Stitch sign-in and invitation registration screens now call the existing Better Auth session endpoints. Both use shared validation, inline field feedback, password visibility, loading states, and safe failures for invalid credentials, rejected invitations, rate limits, and service interruptions. Registration uses the approved 12-character minimum and the original case of the invitation code. The desktop design uses approved Stitch artwork and the mobile layout uses a single form column. AGENTS.md records the tutorial path and read-only scope. Reviewed the tutorial sign-in and navigation patterns and implemented the VideoCraft flows using repository code and assets.

Dashboard, library, scheduling, settings and project pages verify the database-backed session and enabled admission on the server. The sign-in redirect can return to an implemented private page. Sign-out is available in the studio menu and project header. Open private pages handle session expiry and recheck access when users return to the tab. F04 project and dashboard screens use layout previews.

| Verification | Actual result |
|---|---|
| `npm.cmd run typecheck` | Exit 0 with zero diagnostics |
| `npm.cmd test` | 53 passed, 0 failed, 0 skipped |
| `npm.cmd run test:db` | 11 passed, 0 failed, 0 skipped on a disposable local MongoDB replica set |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped. Two new tests cover shared form validation and allowed return destinations. |
| `npm.cmd run build` | Exit 0. Auth, dashboard, project and settings pages are rendered on demand. |
| `node --conditions=react-server runs/f04-browser.mjs` | Exit 0 with local HTTPS, production Next.js, headless Edge and disposable MongoDB 8.0.12. Eleven anonymous requests redirected with no-store. Desktop and mobile covered validation, password visibility, loading and errors, registration, wrong-email, invalid, expired and used invitations, secure cookies, sign-in, sign-out, expired sessions and disabled access. Zero browser runtime exceptions. |
| Visual review | Inspected desktop at 1440px and mobile at 390px and 320px. Screenshots are in the ignored `runs/f04-browser/` directory. |
| `git diff --check` | Exit 0 with a Git line-ending notice only |

The initial Node type check exposed a Next.js module-resolution issue. Moving the page guard into the web layer resolved it. The first browser launch needed permission to start Edge. Later runs tightened sign-out coordination and corrected a disposable disabled-account fixture to satisfy the MongoDB validator. The final browser run passed. Browser verification used emulated mobile viewports.

Changed `AGENTS.md`, `PROJECT_STATUS.md`, `DECISIONS.md`, `next.config.ts`, `app/globals.css`, `app/page.tsx`, both auth pages, the studio layout and five studio pages, the project layout and both project page entry points, `web/auth/page-session.ts`, the access shell and form, session controls, studio and project shells, `src/auth/credentials.ts`, `src/auth/navigation.ts`, `src/auth/http.ts`, `src/db/records.ts`, `tests/auth/access-ui.test.ts` and the storyboard artwork extracted from the approved sign-in Stitch export.

F04 is on `dev`. The owner confirmed that Atlas-backed invitation registration opened the dashboard and reported all 73 automated tests, type checks and the production build passing on `dev`. The owner report covers registration through dashboard arrival. The desktop and mobile checks in the table above used disposable local MongoDB.

### First authorized account

1. Verify ownership of the intended email out of band. With the existing Atlas setup, run `npm.cmd run auth:operator -- invite --email "you@example.com" --verified` using the verified address. Open the reported ignored delivery file privately. The invitation is valid for 24 hours and can be used once.
2. Run `npm.cmd run dev`. Open `/sign-up` at the exact `BETTER_AUTH_URL` configured in `.env.local` (normally `http://127.0.0.1:3000`). Enter your name, the verified email, a password of at least 12 characters, and the invitation. Successful registration opens the studio.
3. Sign out, then open `/projects/new` in a private browser window. Confirm it redirects to sign-in. Sign in with the account you created and confirm the project page opens. After signing out again, try reusing the invitation and confirm registration is rejected.

## F05 — Project management APIs

Implemented P01–P05 on `dev`. The APIs use the owner from the admitted Better Auth session, return private no-store responses and allow only exact-origin mutations. Creation atomically stores a project, a blank draft using the owner's saved default voice, a conversation and an accepted command receipt. Reads and lists exclude deleted and foreign projects. Listing supports all approved filters and signed 24-hour cursors bound to the owner, filter and descending update time and ID order. Rename uses the project metadata revision and returns the current revision and reload URL on conflict. The optional P04 video selection validates the owner, parent and ready or approved state.

Confirmed deletion writes a tombstone, increments the content fence and records the cleanup job, outbox event and command receipt in a single transaction. The project becomes inaccessible immediately. Cleanup status is owner-only at the URL returned by DELETE. Local cleanup removes the draft and conversation, scrubs the tombstone title and original create response, and retains the deletion result for replay. A repeat of the original DELETE and key can resume interrupted local cleanup. When later-stage dependencies are present, the tombstone stays in force and the cleanup job remains queued with its outbox event. Background dispatch and provider, media and publishing cleanup belong to their respective milestones.

Reviewed the read-only tutorial project contracts, service and route adapter. Used the repository's own contracts, transaction wrapper, repositories and canonical hashing. The targeted review covered owner predicates, cursor binding, body bounds, receipt conflicts, revision checks, response projections and the cleanup fence. F06 remains planned.

| Verification | Actual result |
|---|---|
| `npm.cmd run typecheck` | Exit 0 with zero diagnostics |
| `npm.cmd test` | 53 passed, 0 failed, 0 skipped |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped |
| `npm.cmd run test:db` | 19 passed, 0 failed, 0 skipped, including eight F05 tests on disposable MongoDB 8.0.12. Covered two-owner isolation, expiry and disabled admission, expired and tampered cursors, equal-time pagination, canonical and concurrent replay, metadata conflicts, migration gating, tombstoned draft writes and cleanup recovery. |
| `npm.cmd run build` | Exit 0. Next.js reports the project collection, project detail and cleanup status routes as dynamic. |
| `node --conditions=react-server runs/f05-http-smoke.mjs` | Exit 0. Two disposable accounts exercised the built routes. Migration completed and verified on rerun. HTTP checks covered anonymous and cross-owner denial, create and delete replay, filtering, stale rename, owner-only job status and immediate tombstone denial. |
| `git diff --check` | Exit 0 |

The first database run passed 17 of 19 tests. The two deletion tests exposed MongoDB's refusal of an empty `required` array in the cleanup job validator. After correcting the validator and extending the review to malformed Unicode titles, all 19 database tests passed. No paid service was called. Atlas data was untouched during F05 verification.

Changed `PROJECT_STATUS.md`, `DECISIONS.md`, `package.json`, `app/api/projects/route.ts`, `app/api/projects/[id]/route.ts`, `app/api/jobs/[id]/route.ts`, `src/auth/http.ts`, `src/http/request.ts`, `src/db/repositories.ts`, `src/db/schema.ts`, `src/projects/contracts.ts`, `src/projects/cursor.ts`, `src/projects/service.ts`, `src/projects/http.ts`, `src/projects/cleanup.ts`, `src/projects/setup.ts`, `scripts/projects-setup.ts` and `tests/db/projects.test.ts`. The production smoke script is under ignored `runs/`.

The F05 operator command `npm.cmd run projects:setup` installs `003-project-cleanup` using the existing migration credentials. A second run verifies the validators and indexes. The 001 and 002 migration definitions retain their existing checksums.

The owner confirmed that Atlas migration `003-project-cleanup` applied successfully. The F05 implementation is committed on `dev`, with 81 passing automated tests recorded above. The owner report confirms migration application.

## F06 — Dashboard and My Videos library

Implemented on `dev`. The Stitch dashboard now greets the signed-in user and shows their recent projects. My Videos lists saved titles, update dates and independent status badges. It supports whole-library title search, the seven approved status filters and cursor pagination. Create video opens an explicit creation form and then takes the user to their saved project. The library handles rename and confirmed deletion with F05 revision and idempotency rules, and shows empty, loading and retry states. The saved Idea route verifies ownership and displays project metadata. Idea editing and autosave remain assigned to F07.

Referenced the read-only tutorial files `apps/web/app/projects/page.tsx`, `apps/web/components/library/project-library.tsx`, `apps/web/components/library/client.ts`, `apps/web/app/api/projects/route.ts` and `apps/web/app/api/projects/[id]/route.ts`. Adapted the page session gate, cancellable loading, page deduplication, same-key retries and revision-conflict reload patterns. Implemented the Stitch/Midnight Plum layouts, native dialog, owner-scoped restoration of pending creation and server-side title search for VideoCraft's existing routes and contracts. No tutorial code or assets were copied. The dashboard uses approved Stitch artwork and neutral project cards until real thumbnails are available.

| Verification | Actual result |
|---|---|
| `npm.cmd run typecheck` | Exit 0 with zero diagnostics |
| `npm.cmd test` | 53 passed, 0 failed, 0 skipped |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped |
| `npm.cmd run test:db` | 20 passed, 0 failed, 0 skipped. New coverage verifies literal search across pages, ownership, query-bound cursors and invalid search input. |
| `npm.cmd run build` | Exit 0 after resuming the interrupted build and again after the search validation fix. Dashboard, library and saved project routes render on demand. |
| `node --conditions=react-server runs/f06-browser.mjs` | Final exit 0 on the production build with local HTTPS, disposable MongoDB and Edge. Desktop at 1440px verified greeting, recent projects, creation, same-key retry after reload, owner-only project routes, full-library search, filters, pagination, network retry and stale rename recovery. Mobile at 390px and 320px verified layout without horizontal overflow, dialog focus, Escape cancellation, focus return, confirmed deletion and the deleted project's 404. Zero browser runtime exceptions. |
| `git diff --check` | Exit 0 with Git line-ending notices only |

Targeted review covered session-derived ownership, saved route redirects, search validation and cursor binding, revision conflicts, idempotent retries, and dialog focus. The null-character query that MongoDB could not encode now returns a validation error. The first browser run passed both sets of interactions and exited with a proxy teardown error. After correcting the test proxy's shutdown handling, the complete browser run exited 0. Screenshots use disposable test data and are in ignored `runs/f06-browser/`.

Changed the dashboard and My Videos pages, project creation and detail routes, `app/globals.css`, the workspace and studio shells, and the new project creation, library, card and dialog components. Updated `web/projects/client.ts`, `src/auth/navigation.ts`, project DTOs and search contracts in `src/projects/`, the project repository and shared flags in `src/db/`, and auth and database regression tests. F06 changed no dependency, migration or pipeline code. The browser and automated verification above used disposable local MongoDB.

The owner subsequently verified project creation, persistence, search, rename and deletion against Atlas and confirmed F06 was committed. The baseline on `dev` is `18187b5`.

### Manual review

1. Run `npm.cmd run dev` and sign in at the configured `BETTER_AUTH_URL`. Confirm the dashboard shows your name.
2. Use **Create video** to make a disposable project. Verify that its title and Draft badge remain after refreshing its Idea page and that it appears under Recent projects.
3. Open **My Videos** and try title search, the Drafts filter and **Load more** if there are more than 12 matching projects. Rename the test project, refresh, and confirm the new title.
4. On a narrow viewport, open Delete, cancel, then reopen and confirm deletion. Verify the test project disappears and its old URL returns 404.

## F07 — Idea draft API and autosave

Implemented and verified on `dev`, based on F06 commit `18187b5`. The interrupted checkpoint already contained the owner-scoped P06 GET and P07 PATCH (Idea configuration) draft API, shared input contract, transactional revision check and parent mirror, Idea editor, one-second debounced autosave, manual save, conflict comparison and same-tab recovery. The existing draft and pipeline contracts are reused. Blank drafts may be saved, while text and choice limits are validated before persistence. Changes preserve the working storyboard and mark it stale for review. An identical save returns the existing revision.

Recovered the existing browser harness and completed verification. Corrected the option to navigate with an unresolved save by blocking project navigation until the save succeeds or the conflict is resolved. Sign-out also waits for an outstanding Idea save. Recovery copies remain scoped to the authenticated owner and project in session storage, and are purged on confirmed sign-out or account change. The read-only tutorial `apps/web/src/drafts/autosave.ts` and `apps/web/components/idea/idea-editor.tsx` were reviewed for recovery and comparison patterns. The existing VideoCraft implementation and Stitch layout were retained.

| Verification | Actual result |
|---|---|
| `npm.cmd test` | 58 passed, 0 failed, 0 skipped; includes five autosave tests for debounce, in-flight edits, ambiguous writes, conflict recovery and invalid input |
| `npm.cmd run test:db` | 24 passed, 0 failed, 0 skipped; includes four F07 tests for owner/origin isolation, validation, stale storyboard preservation, concurrent revisions and deletion fencing |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped |
| `npm.cmd run typecheck` | Exit 0, zero diagnostics |
| `npm.cmd run build` | Exit 0; production draft route is dynamic |
| `node --conditions=react-server runs/f07-browser.mjs` | Exit 0 on the production build, disposable MongoDB 8.0.12, local HTTPS and headless Edge. The initial sandboxed Edge launch did not complete; running with browser launch permission succeeded. Desktop 1440px verified authenticated load/retry, all fields, single debounced PATCH, save before Storyboard, blocked navigation on revision conflict, comparison/reapply, acknowledged lost response without duplicate PATCH, and recovery of pending input after refresh. Mobile 390px and 320px verified layout without horizontal overflow and caption persistence. Also verified other-owner recovery-copy purge on authenticated reload, save before sign-out and removal of recovery copies. Zero browser runtime exceptions. |
| `git diff --check` | Exit 0 with Git line-ending notices only |

Changed the draft API route, shared input choices and draft schema/service, project HTTP adapter, database records/repository, saved Idea page, project and studio layouts, project shell and session controls, shared form primitives, workspace preview, Idea editor/form, autosave and recovery storage modules, global Idea styles, autosave and database tests, and project documentation. The existing browser harness and four reviewed screenshots are in ignored `runs/f07-browser*` paths. No dependency, database migration or pipeline execution change was required. All 91 automated tests passed in the recovered session. Atlas data was untouched and no AI, speech or other paid service was called.

F07 is ready for owner review. P07 currently accepts Idea configuration only; editable storyboard mutations, AI brainstorming, voice samples, generation and approval remain for their designated milestones. The Storyboard page remains a layout preview. No commit or push was made, and F08 was not started.

The owner subsequently completed all five F07 manual review checks successfully, committed the milestone and pushed it to GitHub. The clean `dev` baseline is `7214ff6`. F07 is accepted.

## F08 — AI brainstorming and voice previews

Implemented on `dev` and verified offline. The existing Idea workspace now has a persistent creative assistant for hooks, angles and takeaways, contextual follow-ups, explicit topic confirmation, loading and failure feedback, and responsive setup/assistant switching. Applying an idea uses S03 and the F07 revision-aware save controller, preserving other settings and edits typed during the request. Generation remains a disabled storyboard action.

- S01 messages, S02 brainstorm, S03 selection and G04 job read use the existing authenticated project HTTP facade. S02 atomically pins the current draft and bounded recent context, reserves usage, allocates the user message sequence, creates the job/outbox and records the idempotent command. Local Next.js `after` dispatch and same-job replay/status recovery use a persisted request-started stage and attempt; only one active job per project. The bounded provider result is validated before storing suggestions and an assistant message. Uncertain calls remain recorded without automatic repeat. Deleted projects and disabled accounts cannot initiate or apply work. Queued brainstorms cancel on deletion or access disable; unresolved external evidence is retained for reconciliation.
- `004-idea-assistant` explicitly extends the F05 jobs/outbox validators and adds messages, stage/attempt history, voice samples and media grants. The existing 001–003 migration checksums are retained; the setup commands verify the successor schema after upgrade. `npm.cmd run ideas:setup` requires the existing operator connection with `collMod` permission on jobs/outbox in addition to collection/index creation privileges. Atlas has not been migrated during this milestone.
- A07 returns both curated Indian English presets with availability and sample asset IDs. V05 grants an owner-bound, ten-minute preview for enabled samples matching the configured voice/model/settings and rights version. The local media route validates the session, grant expiry, catalog and immutable sample hash/size and supports single byte ranges. The player uses an abortable blob and revokes it when replaced/unmounted. No preview synthesizes speech. The operator imports an existing auditioned, eligible, rights-approved MP3 into ignored local storage. Actual synthesis eligibility and rights remain external validation gates.
- Gemini uses the existing `src/providers/gemini.ts` request transport and structured envelope validation with a dedicated 3–5-suggestion schema. Live use is disabled by default. To enable it only after authorized Free Tier/model/quota review, set the existing Gemini key/model, `VIDEOCRAFT_BRAINSTORM_MODE=live`, `VIDEOCRAFT_GEMINI_FREE_TIER_CONFIRMED=1`, and an explicit `VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT` of 1–20 in the ignored server environment. The existing MongoDB rate buckets enforce 10 requests per owner/minute, the configured global daily budget, 60 brainstorm job reads per owner/minute and 30 voice grants per owner/minute. Browser fixture mode was explicitly enabled with `VIDEOCRAFT_F08_OFFLINE_TEST=1` and was clearly labeled. No secrets or provider prompts were logged.

### Tutorial reuse

Read-only reference under `apps/web/`: `src/ideas/contracts.ts` (bounded input/output schemas), `src/ideas/providers.ts` (current prompt versus saved context, structured suggestions and bounded sample handling), `src/ideas/service.ts` (durable claim/idempotency and provider execution outside a transaction), `components/idea/brainstorm.tsx` (same-key recovery, saved-draft gate and explicit idea selection), and `components/idea/voice-preview.tsx` (abortable fetch, blob playback and URL cleanup). These patterns were adapted to VideoCraft's approved schemas and existing Gemini/ElevenLabs configuration, F07 controller and Midnight Plum Stitch workspace. No tutorial assets or source files were copied.

### Verification

| Check | Actual result |
|---|---|
| `npm.cmd test` | 59 passed, 0 failed, 0 skipped, including selection rejection and in-flight autosave regression |
| `npm.cmd run test:db` | 27 passed, 0 failed, 0 skipped on disposable MongoDB 8.0.12; migration upgrade/replay, idempotency, owner isolation, active job fencing, contextual snapshots, selection CAS, ambiguous outcome, deletion/access disable, verified voice catalog and grant expiry |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped |
| `npm.cmd run typecheck` | Exit 0, zero diagnostics |
| `npm.cmd run build` | Exit 0; new brainstorm, messages, ideas/select, voices, sample access and media routes dynamic. Final build had no tracing warnings. |
| `node --conditions=react-server runs/f08-browser.mjs` | Exit 0, production Next.js, local HTTPS, two disposable accounts and headless Edge. F07 autosave, navigation, conflict and refresh recovery passed; F08 persisted conversation and follow-up, explicit cancel/apply, both registered test MP3s decoded and played through owner grants, disabled sample state, mobile assistant switch at 390px and setup at 390/320px; no horizontal overflow or browser runtime exceptions. Reviewed desktop assistant/voice and mobile assistant screenshots under ignored `runs/f08-browser/`. The audio files are offline tone fixtures, not real narrator auditions. |
| `git diff --check` | Exit 0 with Git line-ending notices only |

The first database run exposed an empty required-list validator for optional usage counters, corrected before the final 27-test run. Browser harness retries corrected a DOM serialization assertion and the order of the two catalog presets. Code review also corrected dynamic local sample build tracing, added explicit Free Tier confirmation, preserved draft state on definite suggestion rejection, enforced poll backoff and cancelled queued work on access disable. All 95 automated tests passed in the final run.

Changed `src/ideas/{model,provider,rate,service,voices}.ts`, the new app API/media routes, existing project HTTP/draft/cleanup/setup and DB migration/schema modules, auth admission cancellation, Gemini structured request method, `web/ui/{brainstorm,voice-previews,idea-editor,idea-form}.tsx`, autosave/client/recovery storage, global styles, the F08 setup and sample import scripts, package scripts, `.env.example`, regression tests and milestone documents. No dependencies or package lock changes.

### Owner review and remaining gates

F08 implementation and offline verification are complete. The owner must approve and run the 004 migration against Atlas, verify the exact Gemini Free Tier model/key and quota before enabling live brainstorming, and audition/verify both Indian English ElevenLabs presets and sample-use rights. Register each approved existing local MP3 with `npm.cmd run voices:register -- indian-english-female "path-to-approved-sample.mp3" rights-v1 --eligible --rights-approved` (repeat with `indian-english-male`). The configured voice IDs/model must match the imported sample. Review actual provider suggestions and both real samples before accepting the live capability. No new provider call, paid credit consumption or Atlas mutation occurred in F08 verification. Local dispatch and sample storage are implemented; hosted dispatch/sweep and R2 delivery remain for the designated infrastructure milestones. F09 was not started. No commit, push or merge was made.

### F08 live Gemini failure investigation — 2026-12-21

Owner confirmed Atlas migration `004-idea-assistant`, database connectivity/transactions, Gemini Free Tier and available 3.8 Flash quota, and an authenticated model metadata GET returning HTTP 200 using `.env.local`. The owner reported two failed live brainstorms after HTTP 202 acceptance. Read-only Atlas inspection confirmed the configured live model `gemini-3.8-flash`, explicit Free Tier confirmation and unchanged daily limit of five. Both saved snapshots matched their hashes. Each job had one accepted command, one sent outbox event and one request-started attempt ending in `outcome_unknown`, with no result, provider response ID, token usage, artifact or HTTP/transport diagnostic. Both were terminal `failed`, revision 3, and non-retryable.

| Recorded job | Job duration | Attempt duration | Error |
|---|---:|---:|---|
| `job_81a93667-6411-4d1d-bbb5-cc47c808a3b5` | 1,856 ms | 1,380 ms | `PROVIDER_OUTCOME_UNKNOWN` |
| `job_95aaf1ea-1b43-4e28-9e95-3420d3598055` | 3,776 ms | 3,222 ms | `PROVIDER_OUTCOME_UNKNOWN` |

The confirmed application defect was F08's catch block discarding the shared Gemini transport's detailed HTTP and network failure information. It mapped selected 4xx statuses by matching error-message text, while HTTP 5xx, TLS/socket and other unclassified transport failures all became the same generic unknown outcome. Neither the job records nor the local Next.js trace/log retained the original status or error. The earlier P2.3 prototype reports independently record two Gemini 3.8 Flash HTTP 503 high-demand responses (1,819 and 2,565 ms). These provide a plausible provider-availability explanation for the short F08 failures, but the actual failure status of either F08 POST cannot be recovered from the saved evidence. Available quota and a successful model lookup establish access; they do not establish generateContent success. Google documents temporary overload for HTTP 503. [API troubleshooting](https://aistudio.google.com/docs/troubleshooting), [API errors](https://aistudio.google.com/docs/api-errors).

Fixed `src/providers/gemini.ts`, `src/ideas/provider.ts` and `src/ideas/service.ts`. The shared transport now carries typed HTTP status, elapsed time, timeout/body-read phase and an allowlisted transport code. F08 deliberately discards error response bodies and builds bounded, sanitized messages in the existing SafeError field persisted on the job, stage and attempt. HTTP 503 is explicitly described as temporary unavailability while preserving unknown execution state, non-retryability and the original one-attempt fence. Known rejection/auth/quota statuses are classified by the actual HTTP status. Malformed/blocked/oversized successful responses fail strict validation. The F08 structured request also omits the explicit candidate-count field documented as unsupported for Gemini 3 models; the API default remains one. LOW thinking, 4,096 output token cap, 30-second timeout, 3–5 result schema, model, daily quota reservation and original prototype generation request/report behavior remain intact. This payload compatibility correction does not establish the historical failure cause. [Thinking levels](https://aistudio.google.com/docs/thinking), [structured output](https://aistudio.google.com/docs/structured-output), [GenerateContent reference](https://aistudio.google.com/api-reference/generate-content).

| Targeted verification | Actual result |
|---|---|
| `node --conditions=react-server --test tests/db/ideas-provider.test.ts` | 3 passed, zero failures; actual mock HTTP status including 503 despite misleading body, authorization/quota, transport timeout/socket/body failure, strict invalid/blocked/oversized response and redaction |
| `node --test tests/gemini.test.ts` | 8 passed, zero failures; existing prototype transport, deadline, journal, normalization, replay and request-budget behavior |
| `node --conditions=react-server --test --test-name-pattern 'F08 migration extends\|F08 Gemini' tests/db/projects.test.ts` | 2 matching tests passed, zero failures using disposable MongoDB. Performed migration setup and verified the persisted HTTP 503 diagnostic on job/stage/attempt, one call after replay and dispatch, no raw provider text and retained unknown-outcome evidence after deletion. Other project tests were not rerun. |
| `npm.cmd run typecheck` | Exit 0, zero diagnostics |
| `git diff --check` | Exit 0, Git line-ending notices only |

Existing Atlas records and reservations were read only. The diagnostic script is in ignored `runs/f08-live-evidence.mjs`. No further live Gemini request, model switch, limit increase, paid service, Atlas write, commit, push or merge occurred. No new migration is required. Live F08 acceptance still requires explicit authorization of one new, controlled brainstorming request with the updated transport, then review of its safe HTTP/transport diagnostic or validated suggestions. Preserve both original ambiguous jobs. Voice eligibility/sample registration remains pending. F09 has not started.

### F08 post-D084 end-to-end isolation — 2026-12-21

After the owner restarted the app, read-only Atlas inspection located two additional live jobs. Both pinned the approved model and current draft correctly, reached `request_started` once, and terminated under the existing 30-second client deadline **before response headers**. D084 preserved the diagnostic on the job, stage and attempt. No HTTP status, generated suggestion, assistant message, provider usage or response ID was received. The parent active slot was released, the user's message remained saved, and neither request was retried.

| Job | Total duration | Exact transport result |
|---|---:|---|
| `job_7991d3a8-c556-4c74-ae59-9616bb4163b6` | 31,063 ms | Timed out before response headers after 30,019 ms (deadline 30,000 ms) |
| `job_a0079db9-23e6-4ad9-9f4b-1baf88602061` (latest, different project) | 30,885 ms | Timed out before response headers after 30,005 ms (deadline 30,000 ms) |

The exact failure precedes JSON parsing, suggestion validation, persistence and display. No response content reached the backend. The existing tutorial `apps/web/src/ideas/{providers,service}.ts` and `components/idea/brainstorm.tsx` use a 30-second provider timeout, check HTTP status before decoding, validate structured output, persist completed suggestions and display the saved result. The VideoCraft F08 path follows those same fundamentals with bounded context and durable jobs. The previously successful prototype used the same configured model/transport and a 300-second deadline; its saved second response was written 80,161 ms after request start for the larger storyboard workload. That timing identifies a potential latency constraint if a future brainstorming request succeeds slowly, but does not prove that either timed-out F08 request would have succeeded with a longer deadline.

The owner explicitly approved exactly one minimal direct Free Tier request to isolate provider availability. Executed outside Next.js with the existing `.env.local` model/key, `gemini-3.8-flash`, a synthetic one-word prompt, LOW thinking, a 256-output-token cap, a 120-second diagnostic deadline and no response schema. One reservation was made atomically under the existing owner-minute and global-day limits before one POST. **Actual HTTP 503 Service Unavailable after 1,852 ms to response headers, 1,856 ms total.** No generated content or token usage was returned and no retry was made. This isolates a real Gemini endpoint availability failure from the application's parsing, database and frontend. See [Gemini API errors](https://aistudio.google.com/docs/api-errors). The existing daily bucket was independently read afterwards and contains 5/5 reservations, resetting 2026-12-22 00:00 UTC. No paid service or upgrade was used. Historical job/attempt records were preserved. The only Atlas writes were the approved diagnostic's existing rate reservations; the diagnostic script, exclusive one-attempt marker and sanitized result are in ignored `runs/f08-direct-gemini-once*` paths.

Targeted verification on unchanged application code: `node --conditions=react-server --test tests/db/ideas-provider.test.ts` passed 3/3; `node --conditions=react-server --test --test-name-pattern 'F08 migration extends\|F08 Gemini' tests/db/projects.test.ts` passed both matching tests on disposable MongoDB, including successful mocked suggestions/persistence and exact 503 journaling without retry. The D084 type check and prior browser checks remain valid. `git diff --check` passed with existing Git line-ending notices. No new application defect was established, so no speculative transport, parser, UI, timeout or quota change and no duplicate regression test was introduced. F08 live acceptance is blocked by upstream availability. After the daily allowance resets, any further live diagnostic requires separate owner approval and Free Tier confirmation; if successful brainstorming still exceeds the current deadline, measure its actual latency before aligning the request/job/route deadlines. Voice sample eligibility remains pending. F09 not started; no commit, push or merge.

### F08 Groq brainstorming alternative — 2026-12-21

The owner approved an explicit Groq evaluation limited to F08 brainstorming following D085. The approved PRD describes Gemini for brainstorming and storyboard planning. Gemini remains the default and the existing storyboard/pipeline provider. The alternative is an isolated server configuration for this evaluation, without rewriting the approved designs or enabling any automatic failover.

Reused `src/providers/groq.ts` and its existing `openai/gpt-oss-120b` chat-completions transport, model validation and response envelope. Added a dedicated strict structured-suggestion request using the same F08 system instruction and saved draft/recent conversation context, LOW reasoning and the existing 4,096-output-token cap. The Groq wire schema uses closed, required objects and the application independently enforces the existing 3–5 suggestions, topic/hook/angle/takeaway text limits and rejection of additional fields. Incomplete/refused/invalid responses stop safely. Shared typed diagnostics in `src/providers/request-diagnostics.ts` retain actual HTTP status, elapsed time and safe transport metadata without provider bodies, prompts or keys. Existing Gemini and Groq prototype generation payloads and budgets are preserved.

`VIDEOCRAFT_BRAINSTORM_PROVIDER=gemini|groq` selects the adapter on the server (Gemini by default). Fixture/disabled modes remain independent of live selection. The chosen model is already pinned in the hashed job snapshot; supported Gemini and Groq IDs are disjoint, so the existing model/mode comparison rejects dispatch of a queued job after a provider switch. The same idempotency receipt, jobs, stages, attempts, conversation messages, S03 draft CAS, UI and shared `brainstorm-live-day` budget are reused. An unknown Groq result stays unknown and cannot be reissued through Gemini. No database migration or dependency change. User-facing setup feedback is provider-neutral.

Read-only tutorial reference `apps/web/src/ideas/providers.ts` and `apps/web/src/ideas/service.ts`: retained the injected adapter factory, shared prompt/validation, status-first sanitized diagnostics, transactional command acceptance and provider execution outside the transaction. The tutorial `components/idea/brainstorm.tsx` result/recovery patterns remain covered by the existing F08 UI. No tutorial source files/assets were copied. The existing F08 30-second deadline was reviewed against the 80,161-ms successful Gemini storyboard prototype (larger workload) and the saved successful Groq prototype response (2,454 ms). The F08 deadline stays 30 seconds pending measured live brainstorming latency; no arbitrary timeout, token or rate limit changes.

**Free Tier evidence:** Groq's published Free Plan lists GPT-OSS 120B at 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD, and its docs list the model as supporting strict structured output. The owner confirmed the existing `.env.groq` key's organization is still Free Plan with quota for one test. One authenticated non-generating model metadata GET using the existing key returned HTTP 200, `openai/gpt-oss-120b`, `active=true`. No quota headers were supplied by that lookup; account-specific availability is the owner's dashboard confirmation. The model-check script is in ignored `runs/f08-groq-model-check.mjs`. No generation POST was made. [Groq rate limits](https://console.groq.com/docs/rate-limits), [strict structured outputs](https://console.groq.com/docs/structured-outputs).

| Targeted verification | Result |
|---|---|
| `node --conditions=react-server --test tests/db/ideas-provider.test.ts` | 6 passed, 0 failed; provider selection/gates, strict prompt/schema, valid result and usage, malformed/refused/incomplete response, exact HTTP/transport diagnostics and no cross-provider retry |
| `node --test tests/groq.test.ts tests/gemini.test.ts` | 10 passed, 0 failed; both existing prototype transports, journals and validation behavior |
| `node --conditions=react-server --test --test-name-pattern 'F08 migration extends\|F08 Gemini\|F08 Groq' tests/db/projects.test.ts` | 3 matching tests passed, 0 failed; disposable MongoDB conversation persistence/follow-up, usage, explicit S03 selection, pinned model, replay and shared daily cap after switching |
| `npm.cmd run typecheck` | Exit 0, no diagnostics |
| `npm.cmd run build` | Exit 0, production app compiled with existing dynamic endpoints |
| `git diff --check` | Exit 0 (existing Git line-ending notices only) |

Changed `src/providers/{request-diagnostics,gemini,groq}.ts`, `src/ideas/{provider,service}.ts`, the assistant setup message in `web/ui/brainstorm.tsx`, placeholder `.env.example`, provider/database tests and project documentation. All 19 targeted automated checks passed. No full browser or unrelated regression suite repeated. No live Groq suggestion quality claim is made from mocks; actual creative quality requires the owner review below.

#### Controlled owner verification (one new request)

The existing shared application allowance was 5/5 on 2026-12-21 after D085, resetting at 2026-12-22 00:00 UTC (05:30 IST). Switching provider does not create a new allowance. Wait for the existing reset and confirm provider quota remains available. Preserve the existing `.env.local` database/auth/Gemini configuration and daily limit of five. Add to the ignored `.env.local`:

```dotenv
VIDEOCRAFT_BRAINSTORM_MODE=live
VIDEOCRAFT_BRAINSTORM_PROVIDER=groq
VIDEOCRAFT_GROQ_FREE_TIER_CONFIRMED=1
VIDEOCRAFT_BRAINSTORM_DAILY_LIMIT=5
```

Keep `GROQ_API_KEY` and `GROQ_MODEL=openai/gpt-oss-120b` in the ignored `.env.local`. The existing `.env.groq` remains available to the prototype CLI. Stop the current dev server and restart Next.js, which loads `.env.local`:

```powershell
npm.cmd run dev
```

Sign in, create a fresh disposable Idea project, set topic `Why does the Moon affect ocean tides?`, category Educational, duration 30 seconds, audience Beginners and leave notes/script blank. Send exactly one assistant message: `Suggest three distinct opening hooks and creative angles for this topic, each with a useful takeaway. Avoid unsupported facts.` Allow the job to finish and review the 3–5 relevant, distinct, understandable suggestions against the saved configuration. Refresh to verify persistence and optionally apply one suggestion with explicit confirmation. If the job fails, inspect its preserved diagnostic before any further request; do not resend an uncertain job. To select Gemini again for future brainstorming, change only `VIDEOCRAFT_BRAINSTORM_PROVIDER=gemini` and restart, retaining its verified configuration. The storyboard pipeline still uses its original Gemini provider.

F08 live Groq acceptance awaits the single controlled owner request and review. No new live generation, paid credits or Atlas writes were made; only the model metadata GET was performed. No F09, commit, push or merge.

### F08 initial narration choices

Historical record. D088 below supersedes the Adam/Sarah selection and sample setup.

The owner made Indian English a preference for V1 and selected **Adam (male)** and **Sarah (female)** as the initial options, subject to plan eligibility and sample-use rights. The owner's ElevenLabs metadata identifies both as American English premade voices and found no Indian-accent match in the available premade catalog. The Idea form and A07 preview catalog now use the actual names and accents. The persisted male/female preset identifiers, draft revisions, existing audio and pipeline contracts remain compatible. The existing ignored `.env.elevenlabs` voice mappings were checked locally and match Adam and Sarah. No credentials were displayed or changed.

Migration `005-voice-catalog-accent` adds American English to the deployed voice-sample validator. It preserves legacy rows and prior migration checksums. The catalog serves only approved samples whose accent, label, voice ID, model and settings match the selected narrator. Legacy labels and mismatched configurations are excluded from playback. The import CLI requires explicit attestations for eligibility, reuse rights and ElevenLabs provenance. Synthesis rights and quota must still be checked separately.

**Offline sample audit.** Four original Sarah MP3s from the P2.1 solar prototype matched their recorded audio hashes, ElevenLabs origin, Sarah voice ID and Multilingual v2 model, and decoded to 4.65, 5.85, 9.48 and 5.12 seconds. The shortest candidate is `runs/local/solar-panel/speech-0b0efff9dbd879307522104ed7a243d2e1c6afa7/audio/speech.mp3`. Reuse it after reviewing the clip and confirming rights for the intended audience. No real Adam MP3 was found. Windows mock narration and the browser tone fixtures remain test assets. No real sample was registered, no Atlas migration was applied, and no speech request or credit consumption occurred.

**Availability and rights.** ElevenLabs lists the exact Sarah voice used in the prototype among its Default voices scheduled to expire December 31, 2026. Verify that the precise voice IDs are still selectable before generation and seek owner approval for any replacement. ElevenLabs' Free Plan output is limited to noncommercial use and has attribution requirements when published. Confirm the permitted preview use before importing either sample. [Default voice retirement](https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices), [ElevenLabs output rights](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform).

#### Owner sample verification

1. With approved operator credentials, run `npm.cmd run voices:setup` after migration 004. It needs `collMod` on `voiceSamples`. Run it again to verify. Keep the existing Adam/Sarah settings in ignored `.env.elevenlabs` and load that file when starting Next.js, for example `node --env-file=.env.elevenlabs node_modules/next/dist/bin/next dev --hostname 127.0.0.1`.
2. If Sarah's cached clip is acceptable and its reuse is approved, use that MP3. For any missing sample, confirm the account is Free Plan, overage is disabled, the exact voice and Multilingual v2 are eligible, and the displayed cost fits the current balance. Upon approval, use ElevenLabs Text to Speech with Multilingual v2, stability 50% and similarity 75%, and generate once per missing voice using exactly: “The Moon pulls on Earth through gravity. That pull helps create the rise and fall of ocean tides.” This is 97 input characters per voice. Check the displayed cost before submitting, then download and audition each MP3 privately. If both clips are needed, the estimated total at one credit per character is 194 credits. Stop on timeout or rejection and inspect the usage history before any separately approved repeat. [Text to Speech guide](https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech), [credit pricing](https://elevenlabs.io/pricing).
3. After audition and rights review, import the corresponding original MP3 with the legacy preset key. Replace the file path and rights version with the reviewed values:

   ```powershell
   node --conditions=react-server --env-file=.env.elevenlabs --env-file=.env.db-migration scripts/voice-sample.ts indian-english-female "path-to-reviewed-sarah.mp3" rights-v1 --eligible --rights-approved --elevenlabs-sample
   node --conditions=react-server --env-file=.env.elevenlabs --env-file=.env.db-migration scripts/voice-sample.ts indian-english-male "path-to-reviewed-adam.mp3" rights-v1 --eligible --rights-approved --elevenlabs-sample
   ```

4. Open a saved Idea and check that both names and accents are accurate. Play each registered preview, select a narrator and refresh to confirm the preference was saved.

Verification used disposable MongoDB and offline audio fixtures. The complete projects test file passed 17 tests including migration 005 install/replay, legacy draft compatibility, both A07 labels before migration, unavailable or wrong-identity denial and owner-scoped sample grants. An initial narrowed invocation omitted the test that seeds the legacy male preference and failed its dependent assertion. The full projects file passed. The narrated pipeline and autosave suites passed 12 tests. Type checking, the production build and `git diff --check` passed. Live voice eligibility, rights approval, Atlas migration 005 and real sample playback remain owner gates. The separate F08 brainstorming acceptance gates remain recorded above.

### F08 Meera and Rohan previews — 2026-12-22

The owner confirmed Atlas migration 005 completed, ElevenLabs Free Plan, and `en-indian` metadata for the custom Voice Design narrators **Meera** (female) and **Rohan** (male). The owner generated and auditioned both original MP3s using `eleven_multilingual_v2`. These voices supersede Adam and Sarah. The Idea form and A07 now use the owner-verified names and Indian English accent. The persisted preset IDs and synthesis contracts remain compatible. No schema migration is needed. Migration definitions 004 and 005 retain their checksums.

The configured Meera and Rohan IDs and model match in both ignored `.env.local` and `.env.elevenlabs`. Local sample registration and playback use the configured voice identity and model without a synthesis API key. The pipeline still requires its API key and existing preflight when generating. Both files are mono 44.1 kHz MP3s and passed a full local decode. The MP3 tags carry no voice or model identifier, so provenance comes from the owner's generation and audition evidence. The hashes record the exact reviewed bytes.

| Narrator | File | Decoded duration | SHA-256 |
|---|---|---:|---|
| Meera | `runs/owner-voice-samples/female.mp3` | 6.897 s | `d9b9fc12e304d3b35519444bc580d76f8064a3c3a3267781fd33a8176e38a757` |
| Rohan | `runs/owner-voice-samples/male.mp3` | 6.479 s | `6c65e5a29831411fd3f8568b1b0ee374ca06743544dfceadade82fb93df7516f` |

ElevenLabs permits use of downloaded Free Plan output outside its service for private noncommercial testing, subject to its applicable terms. Keep these previews within that scope. Published Free Plan output requires ElevenLabs attribution. [ElevenLabs terms](https://elevenlabs.io/terms-of-use), [ElevenLabs output rights](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform).

From the repository root, register the verified files using the existing operator configuration. These commands import local files and write catalog records:

```powershell
npm.cmd run voices:register -- indian-english-female "runs/owner-voice-samples/female.mp3" private-noncommercial-v1 --eligible --rights-approved --elevenlabs-sample
npm.cmd run voices:register -- indian-english-male "runs/owner-voice-samples/male.mp3" private-noncommercial-v1 --eligible --rights-approved --elevenlabs-sample
npm.cmd run dev
```

Play both previews in an authenticated Idea workspace, then select a narrator and refresh to verify the saved preference. The separate F08 live brainstorming acceptance gate remains pending. No provider requests or Atlas writes were made in this pass.

Targeted verification passed: 2 matching tests in `tests/db/projects.test.ts` (F08 migration and narration labels/grants, including playback without a synthesis API key) and 6 in `tests/narrated.test.ts`. `npm.cmd run typecheck` and `git diff --check` passed. A before-and-after comparison confirmed the 004 and 005 checksums are identical.

### F08 owner acceptance — 2026-12-22

The owner accepted F08 on `dev`. Live Groq GPT-OSS 120B brainstorming returned suggestions that displayed correctly in the Idea workspace. The owner verified explicit suggestion selection and conversation persistence. On Atlas, migrations `004-idea-assistant` and `005-voice-catalog-accent` completed and both Meera and Rohan samples were registered. The owner verified playback of both real Indian English previews and confirmed that the selected voice persisted after refresh. This closes the owner verification items above.

Groq is the live-verified brainstorming option. Gemini remains the configured default in code and the planned storyboard provider. Its live availability issue remains open. The latest recorded F08 Gemini attempts timed out before response headers, and the separately authorized direct generation control returned HTTP 503. F08 acceptance covers the owner-verified Groq workflow.

The registered Meera and Rohan recordings are approved for private, noncommercial testing only. Keep the files in ignored local storage and playback behind authenticated sample grants. This acceptance grants no commercial or public distribution rights. The shared preset IDs, saved drafts and existing migration checkpoints are preserved.

| Final consolidated check | Result |
|---|---|
| `npm.cmd test` | 59 passed, 0 failed, 0 skipped |
| `npm.cmd run test:db` | 34 passed, 0 failed, 0 skipped on disposable MongoDB or mocked providers |
| `npm.cmd run test:auth` | 9 passed, 0 failed, 0 skipped |
| `npm.cmd run typecheck` | Exit 0 |
| `npm.cmd run build` | Exit 0 with the production Next.js build |
| `git diff --check` | Exit 0 with Git line-ending notices only |

The consolidated closeout recheck passed all 102 automated regression tests, type checking and the production build. This closeout updated only the project records, with no additional live requests or narrator sample regeneration. Local credential files and owner audio samples remain Git-ignored. F08 is ready for commit with owner approval. F09 remains pending.

### Next milestone provider decision — F09 evaluation pending

F08 owner acceptance is recorded above and in D089. Groq GPT-OSS 120B is the verified live brainstorming provider. Gemini brainstorming remains unreliable based on the recorded timeouts and direct HTTP 503. Atlas migrations 004 and 005, Meera and Rohan registration and playback, and private noncommercial preview use are confirmed by the owner.

The owner selected OpenRouter model `nvidia/nemotron-3-ultra-550b-a55b:free` as the first candidate for a future F09 storyboard evaluation. The OpenRouter key is present in ignored `.env.local`. Account access, free availability and storyboard quality have yet to be verified. Once F09 is authorized, use only verified free models and evaluate storyboard quality before selecting a primary model. Preserve the Gemini and Groq integrations. An ambiguous request outcome must never trigger automatic fallback. No paid API calls are authorized. This decision records the evaluation scope while F09 remains unstarted.
