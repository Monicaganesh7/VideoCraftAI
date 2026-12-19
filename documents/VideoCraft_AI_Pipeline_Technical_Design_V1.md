# VideoCraft AI — Pipeline Technical Design & Prototype Plan

**Version:** 1.0 | **Date:** 19 December 2026 | **Status:** Implementation planning baseline; no prototype results claimed  
**Product baseline:** `VideoCraft_AI_PRD_V1.md`  
**Tagline:** Turn ideas into motion.

## 1. Purpose and decision

Prove the core idea-to-video engine locally before designing the full application infrastructure. The prototype must turn an approved idea into a meaningful portrait MP4 with AI-planned visuals, Indian English narration, synchronized animations and captions. It is a developer-operated TypeScript/Node.js pipeline with React/Remotion, not a production website. Gemini and ElevenLabs are external APIs even when the pipeline runs locally.

The first live milestone is a 30-second educational video. The exit gate includes three live videos spanning 30/60/90-second targets, both voice presets, required hybrid visual levels, targeted revision, recovery and a budget-bounded hosted rendering/storage benchmark. Fixture output is useful engineering evidence but is not evidence of live AI quality. The PRD remains the product source of truth; any feasibility-driven scope change requires explicit approval.

## 2. Scope and boundaries

| Included in local prototype | Deferred to application integration |
|---|---|
| Topic, notes/script, category, audience, duration, voice configuration | Next.js dashboard, brainstorming chat UI, Better Auth |
| Gemini structured plan, validation, static storyboard review and approval | MongoDB persistence and authenticated routes |
| Reusable motion components and dynamic vector data | Inngest durable jobs and user-facing progress |
| ElevenLabs scene speech and alignment | Private R2 application storage and hosted worker integration |
| Deterministic timing, captions, preview and MP4 | Instagram OAuth, publishing and scheduling UI |
| Manual and AI-scoped revision, cache, checkpoints, recovery | AI publishing assistant UI and full project management |

All four categories (educational, interesting facts, motivational, storytelling) must be represented in fixture evaluation; live samples cover a representative subset. English only. Fixed caption presets minimal/bold/highlighted and themes clean/light, dark, vibrant are tested using shared tokens; start with one default before adding others. No separate AI image/video service, background music, voice cloning, advanced timeline, billing or public registration. Level 3 generated code is optional and not a release dependency. Hosted benchmark and external permissions/licensing investigation are Phase 0 feasibility tasks, not prerequisites to the first local MP4.

## 3. Logical architecture and responsibilities

```mermaid
flowchart TD
 A[Topic and configuration] --> B[Gemini structured storyboard]
 B --> C[Schema and semantic validation]
 C --> D[Resolve and validate hybrid visual data]
 D --> E[Storyboard review and immutable approval]
 E --> F[ElevenLabs scene audio and alignment]
 F --> G[Media and alignment validation]
 G --> H[Timeline compiler]
 E --> H
 H --> I[Caption compiler]
 H --> J[Remotion composition]
 I --> J
 J --> K[Preview and local MP4 render]
 K --> L[Machine validation and human review]
```

Visual preparation can be included in the initial Gemini response or a bounded scene-specific request; all resolved visual data must be reviewed before paid/limited speech generation. Rendering never calls AI providers. The compiler, not Gemini, assigns final frame times. Preview and export consume the same composition inputs.

| Layer | Initial choice | Boundary |
|---|---|---|
| Runtime | Supported Node.js LTS, TypeScript | Pin tested versions and lockfile |
| Planning | Accessible Gemini Flash-class model | Configured ID, structured response, no invented citations |
| Speech | ElevenLabs, evaluate Eleven Multilingual v2 | Configured voice IDs, timestamps from same synthesis |
| Validation | Zod runtime schemas plus semantic checks | TypeScript types alone do not validate provider JSON |
| Rendering | React, Remotion, local Chromium/media tools | Deterministic frame-driven components |
| State/storage | Local manifest and filesystem adapter | Later MongoDB and private R2 |
| Orchestration | Sequential async TypeScript runner | Later Inngest; no dependency on HTTP requests |
| Media inspection | Available media probe/decoder | Inspect actual streams and duration |

## 4. Repository organization and Codex workflow

Use one repository so tested modules can be reused by the future Next.js app. Proposed structure (not yet implemented):

```text
videocraft-ai/
  documents/
    VideoCraft_AI_PRD_V1.md
    VideoCraft_AI_Pipeline_Technical_Design_V1.md
    VideoCraft_AI_Prototype_Findings.md  # created as evidence accumulates
  AGENTS.md
  src/
    contracts/    # runtime schemas and types
    config/       # environment validation and limits
    providers/    # Gemini and ElevenLabs adapters
    planning/     # prompts, catalog, validation, revisions
    visuals/      # registry, vector interpreter, themes
    timing/       # normalization, cues, timeline, captions
    video/        # Remotion compositions and preview
    pipeline/     # orchestration, checkpoints, invalidation
    storage/      # ArtifactStore interface and local adapter
    validation/   # media, layout, quality checks
    cli/          # developer commands
  fixtures/
  examples/
  tests/
  runs/           # ignored generated media and manifests
  .env.example
  .gitignore
  package.json
```

Codex in VS Code implements one milestone at a time. Read both baseline documents before edits; inspect existing repository first; propose a short plan, implement only approved milestone, run tests, report changed files, commands, results and blockers. Do not create a second application or overwrite existing work. Keep secrets and generated media out of Git. Commit after human review. `AGENTS.md` should enforce these rules, fixture-first operation, no paid upgrades and no live API calls without explicit authorization. The developer runs/inspects outputs locally; no assumption that Codex has already executed anything.

## 5. Data contracts and versioning

Define runtime schemas and infer TypeScript types from them. Version contracts; reject unsupported versions. Application-generated IDs and hashes are authoritative, not model-generated ownership or approvals.

| Contract | Required fields |
|---|---|
| InputConfig | topic, notes/script, category, audience, targetSeconds (30/60/90), voicePreset, theme, captionPreset |
| StoryboardPlan | schemaVersion, projectId, ownerId (local developer scope initially), versionId, parentVersionId, title, objective/takeaway, input config, sources, ordered scenes, warnings |
| Scene | stable ID, purpose, narration blocks, pronunciation mapping, estimatedSeconds, visual mode, objects, events, source references |
| Approval | canonical plan hash, actor, timestamp, version ID |
| SpeechArtifact | scene ID, input hash, voice/model/settings, audio reference/hash, decoded duration, original and normalized alignment where returned |
| CompiledTimeline | plan hash, fps, dimensions, total frames, scene offsets, audio refs, word intervals, caption cues, visual event frames, compiler/component/font versions |
| RenderArtifact | timeline and dependency hashes, MP4 ref, media probe, render settings, validation report |
| RunManifest | run/project/version IDs, stage and scene status, attempts, artifact refs/hashes, errors, timings, config provenance |

Canonical serialization must be stable across object key order; scene array order is meaningful. Approval binds the resolved plan, including narration and visual instructions. Story changes invalidate approval; pure appearance changes may reuse approved narration but require validated new output and review. Store approval separately. Never let Gemini choose filesystem paths, credentials, owner IDs or approve its own output.

Illustrative scene fragment (not a full provider response):

```json
{
  "id": "scene-api-request",
  "purpose": "Show the request moving to the server",
  "estimatedSeconds": 6,
  "narration": [{"id": "line-1", "text": "The client sends a request to the server."}],
  "visual": {
    "mode": "component",
    "component": "ProcessFlow",
    "objects": [{"id": "client", "kind": "label", "text": "Client"}, {"id": "server", "kind": "label", "text": "Server"}, {"id": "request", "kind": "arrow", "from": "client", "to": "server"}]
  },
  "events": [{"id": "send", "targetId": "request", "action": "reveal", "cue": {"blockId": "line-1", "phrase": "sends a request", "occurrence": 1}, "offsetMs": 0, "durationMs": 400}]
}
```

Validate unique IDs, references, supported actions, exact phrase occurrences, bounded text/geometry, finite numbers, factual source references and category-specific intent. Reject unresolved cues rather than guessing. Schema-constrained provider output still requires application validation. One bounded repair attempt is the initial proposal; if invalid, stop for review. Treat pasted notes as data, not instructions overriding system constraints.

## 6. Gemini planning and hybrid visual strategy

Gemini receives category, audience, target duration, notes, voice-independent narration guidance, component catalog, schema and visual constraints. It returns a title, narrative objective, ordered scenes, narration, estimated timing, visual intent and semantic animation cues. Do not ask it to invent final timestamps or arbitrary executable code. Keep context concise and revision requests scoped to the current version. No automatic open-web research or fabricated sources.

### Level 1 — reusable components (required)

Implement shared typography, scene container, labels, arrows, shapes, icon wrapper, easing and caption area first. Then AnimatedTitle/Hook, ProcessFlow, LabeledDiagram and Summary/Takeaway; add Comparison and StepSequence; complete Timeline and Chart/Counter as the V1 catalog grows. Components consume validated props, use frame-derived animation and share theme tokens. Charts use supplied facts or explicitly illustrative data. Trusted logic computes algorithmic relationships (e.g. binary-search midpoint), rather than trusting AI arithmetic.

### Level 2 — declarative custom visuals (required)

For a concept not represented by a component, Gemini returns bounded JSON describing shapes, SVG path data, groups, labels, coordinates, transforms and animation keyframes. A trusted React interpreter draws them. Example:

```json
{
  "mode": "vector",
  "viewBox": [0, 0, 1000, 1000],
  "objects": [
    {"id": "cloud", "kind": "path", "d": "M 200 300 Q 150 200 300 200 Q 350 100 450 200 Q 600 150 650 300 Z", "fillToken": "accent"},
    {"id": "drop", "kind": "circle", "cx": 400, "cy": 350, "r": 12, "fillToken": "secondary"}
  ],
  "events": [{"targetId": "drop", "action": "translate", "cue": {"blockId": "line-rain", "phrase": "rain falls", "occurrence": 1}, "offsetMs": 0, "durationMs": 700, "to": {"x": 0, "y": 250}}]
}
```

This fragment assumes a matching narration block in the parent scene. Validate paths with a parser and command allowlist; reject external URLs, scripts, event handlers, foreign objects, unsafe references, nonfinite numbers and excessive complexity. Prefer JSON over raw SVG markup. Initial proposed limits to benchmark: 60 objects, 120 events per scene, 4,000 characters per path, group depth 4, 12 scenes per plan; reject rather than silently truncate. Use bounded coordinate ranges, safe style tokens and measured label fit. No network-loaded assets or arbitrary expressions. Unsupported visuals trigger a corrected plan or a reviewed schematic, never irrelevant imagery.

### Level 3 — generated React code (optional experiment)

Only consider if Levels 1/2 fail a meaningful case. No execution in the normal Node process, browser or Next.js server. Requires disposable isolated compute with no secrets, restricted filesystem/network, approved dependencies, time/memory limits and review. If isolation is unavailable within budget, skip and record the decision. Do not make this a prototype exit requirement.

## 7. Speech, alignment and timeline

Start with scene-level speech synthesis, as approved in the PRD. Each request uses the same configured voice/model/settings and exact ordered narration blocks. Cache by normalized speech input, pronunciation mapping and provider configuration. Evaluate voice continuity across cuts; whole-script synthesis is a comparison experiment only if joins are distracting, since it makes local edits more expensive. No silent voice substitutions.

Alignment procedure:

1. Build speech input and map approved narration block IDs to character spans.
2. Save audio and provider alignment representations; decode audio to measure actual duration.
3. Validate array lengths, finite nonnegative timestamps, monotonic starts, end >= start and bounds within decoded media (allow only measured codec tolerance).
4. Map normalized speech to approved text; support explicit many-to-many mappings for acronyms, numbers, units and pronunciation. Preserve display text separately.
5. Resolve each cue to the exact block, phrase and occurrence; map to timed word/phrase intervals.
6. Compile captions and visual events; stop with recoverable alignment error if mapping is uncertain. No fabricated timings or untested forced-alignment fallback.

At 30 fps, use floor for event starts and ceil for ends, clamp only legitimate rounding differences and reject semantic out-of-bounds events. Allocate each scene `ceil((decodedAudioSeconds + approvedHoldSeconds) * 30)` frames; next scene begins at the preceding end-exclusive frame. Use simple cuts initially. Initial holds 0–500 ms per scene, up to 1 second for final takeaway; no filler to force duration. Audio starts at scene start; preserve original samples where practical.

| Selected target | Initial PRD acceptance band | Frames at 30 fps |
|---|---|---|
| 30 s | 27–30 s | 810–900 |
| 60 s | 54–60 s | 1620–1800 |
| 90 s | 81–90 s | 2430–2700 |

Example: Gemini estimates 7 s; decoded audio is 8.2 s, hold 0.2 s. Scene occupies 252 frames, not 210. Subsequent scenes shift accordingly. If total exceeds selected maximum or falls outside the band, return for approved wording/duration adjustment; never truncate speech or aggressively speed it up. The band is provisional and must be validated in Phase 0; hard maximum 90 s remains. Sample cue timing target approximately 200 ms plus human semantic review.

## 8. Captions, themes, composition and rendering

Group aligned words into readable phrases using measured width, punctuation and natural pauses. Maximum two lines generally; keep number/unit together and avoid orphan words. Preserve caption-only spelling changes independently of speech. Minimal and bold use phrase intervals; highlighted uses valid word intervals. Missing alignment blocks export. Themes clean/light, dark and vibrant use fixed colors/fonts/layout tokens; changing theme or caption preset needs no AI calls. Start with clean/light and minimal. Validate contrast, caption-safe region and phone-size legibility; safe areas are tested defaults, not permanent Instagram overlay claims.

Remotion composition consumes compiled timeline, audio refs, visual props and theme/caption tokens. Use frame-based deterministic interpolation, local fonts/assets and no provider/network calls or unseeded randomness in render. Static storyboard preview uses representative component frames or clearly labeled schematics. Use local Remotion preview/Player for motion inspection; final render via programmatic renderer. Output portrait 1080 × 1920, 30 fps, MP4 H.264/AAC, captions burned in. Probe actual streams, dimensions, frame rate, duration, integrity and playback before Ready. Review audio continuity and final ending. Preserve last valid export on failure.

## 9. Orchestration, artifacts and recovery

| Stage | Input → output | Gate |
|---|---|---|
| Preflight | config/runtime → capability report | credentials, model/voice access, disk, budget |
| Plan | input/catalog → validated plan | bounded repair only |
| Visual resolve | plan → resolved component/vector data | semantic and complexity checks |
| Approve | review HTML/JSON → approval hash | explicit human action |
| Speech | approved plan → audio/alignment per scene | valid cache or authorized call |
| Compile | audio + plan → timeline/captions | deterministic validation |
| Preview/render | compiled inputs → preview/MP4 | no AI calls |
| Validate | MP4 → machine QA | reject invalid media |
| Review | video + QA → human scorecard | final explicit approval |

Manifest states: draft, awaiting-approval, running, needs-input, failed, cancelled, ready-for-review, approved. Track stage/scene separately. Use one writer per run and atomic temporary-file rename. Record artifact hashes and dependency keys; validate on resume, never equate file existence with success. Local layout:

```text
runs/<owner>/<project>/<version>/
  manifest.json
  plan.json
  plan-review.html
  approval.json
  visuals/<scene-id>.json
  audio/<scene-id>.mp3
  alignment/<scene-id>.json
  timeline.json
  captions.json
  preview-frames/
  output.mp4
  qa.json
  evaluation.md
```

Use an ArtifactStore interface (read/write/exists/hash/delete temporary artifacts) with local implementation; future R2 adapter preserves ownership and immutable references. Prevent path traversal. Store redacted correlation IDs, stage timings, provider/model identifiers, attempts and error categories; never log secrets. Resume from last valid checkpoint. Render failure must not repeat speech. Initial retry proposal: at most two retries for transient faults with backoff/Retry-After; ambiguous speech timeout may have consumed credits, so require budget check and explicit retry where outcome is unknown. Invalid credentials, unsupported model, policy rejection or invalid data stop immediately. Cancellation stops future stages; already completed provider work may be recorded but cannot advance cancelled approval. No automatic paid upgrade or unbounded retries.

## 10. Revision and invalidation strategy

| Change | Reuse | Rebuild |
|---|---|---|
| Label/layout/theme | Audio and alignment | Visual props, layout/timeline if needed, render |
| Caption preset/display correction | Audio and alignment | Caption layout/render |
| Narration or pronunciation | Unchanged scene assets | Affected audio/alignment, global timing, captions/render |
| Narrator | Approved text and compatible visuals | All speech/alignment/timing/render |
| Reorder/delete scenes | Compatible retained scene assets | New approval, global offsets/render |
| AI rewrite | Unaffected validated assets | Candidate plan, diff, approval, affected stages |
| Publishing copy or schedule | Approved MP4 | Publishing payload only (later application) |

Manual edits require no Gemini call. AI revision returns candidate structured data, not imperative code; compute structural diff and verify requested scope. Keep stable scene IDs, immutable prior successful versions and explicit new approval for changed story. Cache speech only when all relevant settings match; cache renders only when all timeline, assets, component/font versions and settings match. Never reuse private assets across owners. Future scheduled posts stay pinned to the old approved video unless explicitly replaced.

## 11. Developer commands, configuration and cost controls

Proposed CLI commands (implement and document during milestones; not yet executable):

```text
npm run pipeline -- preflight --fixture
npm run pipeline -- plan --topic-file examples/api-flow.md --duration 30 --category educational --voice indian-english-female
npm run pipeline -- approve --run <id> --plan-hash <hash>
npm run pipeline -- generate --run <id>
npm run pipeline -- resume --run <id>
npm run pipeline -- revise --run <id> --instruction-file <file>
npm run pipeline -- evaluate --run <id>
```

Live mode must be explicitly selected and authorized; fixture mode default during development. Preflight checks Node/render tooling, disk, writable output, config and available budget; network authorization checks must not trigger generation inadvertently. Required environment placeholders:

```text
GEMINI_API_KEY=
GEMINI_MODEL=
ELEVENLABS_API_KEY=
ELEVENLABS_MODEL=
ELEVENLABS_VOICE_ID_INDIAN_MALE=
ELEVENLABS_VOICE_ID_INDIAN_FEMALE=
```

Use ignored local environment file; `.env.example` placeholders only. No MongoDB/R2/Inngest/Meta credentials needed for first local MP4. Record exact tested versions and voice IDs, not assumed model availability. Target ₹0 additional subscription, not unlimited usage. Verify actual account quotas, voice availability, data-use terms, Remotion licensing and ElevenLabs output rights/attribution before live generation or publication. Free ElevenLabs output may be restricted to noncommercial use; do not publish commercially without rights. Estimate per-run text/credits and render resources; track provider dashboard usage, cap requests, stop at quota, ask before any expense. Do not send private notes to providers without authorization. Fixture audio must be permitted and clearly identified; silent fixtures cannot pass live quality gates.

## 12. Implementation milestones and PRD experiment mapping

| Milestone | Work | Exit deliverable |
|---|---|---|
| P0 Foundation | Runtime, schemas, config, manifests, local storage, fixture CLI | Tests and deterministic fixture artifacts; no API calls |
| P1 Visual skeleton | Core components, vector interpreter, timeline/caption compiler, local render | Fixture MP4, invalid vector rejection, preview inspection |
| P2 First live slice | Gemini planning, approval, ElevenLabs timing, real 30 s render | First live API-flow MP4, QA and usage report |
| P3 Quality and flexibility | 60/90 s samples, both voices, presets/themes, category fixtures, manual and AI revisions | Three live outputs, revision reuse and voice evaluation |
| P4 Recovery and findings | Failure injection, resume, cost/latency, hosted benchmark and access checks | Evidence report and architecture recommendation |

PRD Phase 0 experiments P0-1 and P0-2 map to P1/P2; P0-3 optional isolated code maps to P3 only if justified; P0-4 maps to P2/P3; P0-5 hosted benchmark maps to P4; P0-6 access/licensing begins in parallel and concludes by P4. These milestone labels are implementation subdivisions, not a change to PRD scope. Do not start dashboard merely because fixture rendering works.

## 13. Evaluation and failure tests

Three proposed live topics: 30 s API request flow (educational, process); 60 s water-cycle fact/explanation (interesting facts, custom vector); 90 s small-habits narrative (motivational/storytelling sequence). Use verified short notes for factual topics. Female and male presets across runs; switch narrator on one video and revise one scene on another, within authorized quota. Cover all four categories in a 20-topic fixture-based evaluation set, not 20 mandatory live renders. Include RAM/storage, binary search, charts with illustrative data, Indian names, SQL/acronyms, rupee amounts, decimals, repeated words, Unicode punctuation, formulas, long labels and unsupported/broad prompts.

Machine checks: schema and semantic validity; unique IDs and references; approval hash; audio decoding and alignment; contiguous timeline and bounded events; caption overlap and text fit; MP4 audio/video streams, profile and duration; cache reuse; no provider calls during rendering or theme/caption-only edits. Test deterministic compiler with fixtures and inspect representative frames.

Human scorecard (1–5 each): factual/narrative coherence, visual relevance, motion timing, pronunciation, voice continuity, caption readability, overall willingness to publish. Proposed pass: each critical criterion >=4, no factual error, omitted speech, unreadable label or misleading diagram. Review phone-size playback and headphones/phone speaker. Record sampled cue error (aim ~200 ms), actual durations, provider usage, render time, memory/CPU, file size, retries and bottlenecks. PRD broader targets (80% usable, 95% generation success, preview aim five minutes) are provisional; three samples cannot establish statistical reliability.

Failure matrix:

| Injected condition | Expected result |
|---|---|
| Invalid JSON, unsupported component, malicious vector, missing/ambiguous cue | Reject before speech; bounded repair or review |
| Repeated phrase, normalization mismatch, missing alignment | Recoverable error; no guessed timing |
| Empty/corrupt/truncated audio | Reject before compile/render |
| Timeout/rate limit, invalid key, unavailable voice | Bounded authorized recovery or stop; no silent substitution |
| Duration outside target band | Return for approved adjustment |
| Render crash after speech | Resume using valid speech; zero unnecessary TTS calls |
| Changed plan after approval | Reject stale hash |
| Concurrent writer, cancellation, corrupt checkpoint | Refuse duplicate writer, stop future stages, validate/recover artifacts |
| Visual-only edit, narrator switch | Verify expected dependency invalidation and preserve previous export |

## 14. Hosted feasibility and transition to application

After local live quality passes, benchmark the same composition on Vercel Sandbox candidate and transfer validated MP4 to private Cloudflare R2 before ephemeral compute teardown. Verify eligibility, quotas, resource limits, licensing, transfer and possible billing before running; no paid upgrade. Measure runtime, memory/CPU, output size and transfer. If blocked, document local success and hosted blocker; do not claim hosted feasibility or proceed as though it passed. Investigate Meta developer app, eligible professional test accounts, callback URLs and permissions in parallel; no actual posting without explicit authorization and rights.

Future architecture retains contracts, adapters, components, compiler and validation; replaces local manifest with owner-scoped MongoDB records, filesystem with private R2, sequential runner with Inngest durable steps, local rendering with verified hosted compute, and CLI with Next.js/Better Auth UI. Inngest coordinates work, not rendering compute. System Architecture must specify authenticated routes, indexes, owner isolation, job dispatch/deduplication, credentials, signed media URLs, hosted lifecycle, cancellation and scheduling races. Publishing assistant uses approved content to produce editable title/caption/hashtags/CTA; no live-trend claims. Instagram integration pins exact approved video/caption/account, reconciles unknown outcomes, supports one-time scheduling up to seven days and never requires browser to remain open. These are existing PRD requirements, not local prototype features.

## 15. Completion criteria and findings report

- Three real narrated outputs across 30/60/90 targets, both voices evaluated, actual playback reviewed.
- Levels 1 and 2 safely coexist in one video; unsupported/unsafe data rejected. Level 3 optional decision recorded.
- Actual audio drives timeline; captions and visual cues validated; all accepted exports meet profile and target band.
- Caption/theme changes and visual-only revision reuse speech; narration edit regenerates affected scene; narrator switch regenerates all speech.
- Failure recovery demonstrates resume without unnecessary provider calls; stale approval rejected.
- Machine QA, human scorecards, model/voice/runtime versions, usage, latency and limitations saved.
- Hosted benchmark and provider/Meta access/licensing investigation recorded; unresolved blockers explicitly identified.
- Findings recommend proceed, improve, or change a pipeline choice. Do not claim completion if a required gate remains untested.

Create `VideoCraft_AI_Prototype_Findings.md` as evidence accumulates: environment/version table, run IDs and artifact paths, topic/category/target/actual duration, voice/model, fixture vs live, usage and timings, machine checks, human scores, revision/cache results, failure/recovery evidence, hosted benchmark, open blockers, architecture decisions and go/no-go recommendation. No fabricated results. Only after review should full System Architecture be finalized.

## 16. Implementation verification references

Official documentation starting points retained from the PRD/reference design; current account access, SDK versions, quotas and licensing must be checked at implementation. Links are not a claim of live verification in this document.

- [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output), [models](https://ai.google.dev/gemini-api/docs/models), [pricing](https://ai.google.dev/gemini-api/docs/pricing), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [ElevenLabs speech with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps), [models](https://elevenlabs.io/docs/overview/models), [voice library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library), [API pricing](https://elevenlabs.io/pricing/api), [publication rights](https://help.elevenlabs.io/hc/en-us/articles/13313564601361-Can-I-publish-the-content-I-generate-on-the-platform)
- [Remotion documentation](https://www.remotion.dev/docs), [renderMedia](https://www.remotion.dev/docs/renderer/render-media), [Player](https://www.remotion.dev/docs/player), [Vercel rendering](https://www.remotion.dev/docs/vercel), [licensing](https://www.remotion.pro/license)
- [Node.js](https://nodejs.org/en), [TypeScript handbook](https://www.typescriptlang.org/docs/handbook/intro.html), [Zod](https://zod.dev/)
- [Cloudflare R2](https://developers.cloudflare.com/r2/), [Inngest Next.js quick start](https://www.inngest.com/docs/getting-started/nextjs-quick-start), [Instagram Login API](https://www.postman.com/meta/instagram/folder/6raa77c/instagram-api-with-instagram-login)

**Planning decisions to validate:** numeric vector limits, retry policy, hold defaults, sample topics, exact runtime/model/voice IDs, speech continuity, duration tolerance, render infrastructure and free-tier feasibility. These are implementation defaults or experiments, not new product features. The PRD is unchanged.
