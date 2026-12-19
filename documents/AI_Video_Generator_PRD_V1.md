# AI-Powered Short-Form Video Generator
## Product Requirements Document (PRD) — V1.0

| Document information | Decision |
|---|---|
| Version | 1.0 |
| Date | 19 December 2026 |
| Status | Approved V1 scope; implementation planning baseline |
| Product name | To be finalized; neutral working title used throughout |
| Release | Controlled access for approved individual users |
| Product format | AI-powered web application for short-form animated videos |
| Primary output | Vertical MP4, 1080 × 1920, 30 FPS, up to 90 seconds |
| Budget policy | No new paid subscriptions; controlled free-tier usage |
| Reference | Tutorial PRD: NamasteVideo.ai, Version 2.0 (24 September 2026), supplied as `PRD (1)(1).md` |

This document defines what the product must do, who it serves, how its features work together, and the conditions for accepting V1. It is our own product specification, not a reproduction of the tutorial. The tutorial's core workflow and technology choices are retained, with six approved enhancements and a hybrid motion-graphics architecture. Implementation details that require experiments are marked as such.

---

## 1. Product vision

Create an AI-powered short-form video platform that helps creators and educators transform ideas, notes, or scripts into engaging animated videos with intelligent storyboarding, natural AI voiceovers, synchronized captions, and Instagram publishing capabilities.

A user should be able to concentrate on what they want to communicate rather than manually writing a script, drawing diagrams, recording narration, synchronizing subtitles, or assembling video frames.

The product is a motion-graphics video generator, not a general-purpose cinematic text-to-video model. Gemini plans the content and visual instructions; our React and Remotion engine constructs the animated video. ElevenLabs supplies the narration. Our application handles timing, validation, persistence, review, revisions, and delivery.

### 1.1 Target users

- **Educators:** explain concepts and processes using animated diagrams and clear narration.
- **Content creators:** create short, visually engaging posts with a consistent workflow.
- **Fact and knowledge creators:** present interesting information in a concise format.
- **Motivational and storytelling creators:** communicate a message or short story using expressive text, illustrations, and motion.

The initial audience is primarily English-speaking Indian viewers. V1 users have private independent accounts, and access is restricted to approved email addresses. The system is not open to unrestricted public registration.

### 1.2 Problems to solve

1. Users may have an idea but struggle to find an effective angle.
2. Writing engaging narration and breaking it into scenes takes time.
3. Producing visual explanations requires design and animation skills.
4. Audio, captions, and visual timing require repetitive editing.
5. A small change should not require generating everything again.
6. Exporting and publishing across separate tools introduces friction.

### 1.3 Value proposition

One connected workflow from idea to approved social video, with control over the story, style, narrator, revisions, and publishing destination.

### 1.4 Product principles

- Human approval before paid/limited-resource production and before external publication.
- Visuals must communicate a topic, not merely decorate a script.
- Reuse existing assets and components wherever possible.
- Real working functionality, persistent projects, and recoverable background operations.
- Prefer understandable, maintainable systems over advanced features that increase cost and complexity.
- No promises of guaranteed factual accuracy, viral reach, unlimited generation, or perfectly timed publication.

---

## 2. Locked V1 scope

### 2.1 Capabilities

| Area | V1 requirement |
|---|---|
| Authentication | Approved-email registration, individual sign-in, sign-out and session handling |
| Account | Private dashboard, basic profile/preferences, individual project ownership |
| Input | Topic/prompt, pasted notes or script, optional AI brainstorming with conversation context |
| Categories | Educational, motivational, interesting facts, storytelling |
| Duration | User chooses 30, 60 or 90 seconds as the target duration; hard maximum 90 seconds |
| Audience | Optional target audience context |
| Language | English narration and captions |
| Narrator | Two curated Indian English presets: Male and Female, with samples |
| Storyboard | Combined script, ordered scenes, visual intent, estimated timing, review and approval |
| Visuals | Hybrid reusable components and validated AI-generated visual/animation data |
| Editing | Basic manual scene controls plus natural-language revisions |
| Captions | Automatically synchronized, editable display text and simple presets |
| Themes | Small set of predefined visual themes |
| Rendering | Remotion-based animated 9:16 output; preview, approve, render, validate and download |
| Storage | Private media storage, persistent projects and versions |
| Publishing assistant | Suggested title, Instagram caption, hashtags and call to action |
| Instagram | One eligible professional account per user; connect/disconnect/reconnect, publish Reels |
| Scheduling | One-time publication of an approved video up to seven days ahead |
| Recovery | Autosave, progress, retry, cancellation where safe, previous valid output preservation |

### 2.2 Six approved enhancements relative to the tutorial

| Enhancement | Implementation boundary | Incremental cost/complexity |
|---|---|---|
| Multiple content categories | One selector and category-specific instructions within the same planner/renderer | Low; small prompt variation |
| Duration selection | 30/60/90 target passed to planner and measured timing validation | Low; shorter videos also reduce resource use |
| Basic manual scene editing | Edit narration/labels, reorder/delete scenes, choose compatible visual and caption settings; scene-scoped regeneration | Moderate; provider use only for requested or necessary regeneration |
| AI publishing assistant | Extend tutorial's caption suggestion to title, hashtags and CTA in one optional Gemini response | Low; additional bounded Gemini usage |
| Caption presets | Local styles rendered by the same caption engine, e.g. minimal, bold and highlighted | Low; no additional AI call |
| Simple visual themes | Fixed color, typography and layout tokens, e.g. clean, dark and vibrant | Low; no additional AI call |

The hybrid visual system is a technical implementation decision, not a seventh user-facing feature. Script input, project preferences, revisions, caption corrections, Instagram integration and scheduling build upon the tutorial's core workflow.

### 2.3 Not included in V1

- Photorealistic AI video/image generation, cinematic footage, avatars, face animation, voice cloning, or a separate video-generation provider.
- Complex character animation, full timeline editing, multitrack controls or frame-by-frame editing.
- Additional output languages, dubbing, other aspect ratios, or more voice presets.
- Custom brand kits, logo uploads, brand/theme editor, background music or soundtrack library.
- File-based PDF ingestion, website scraping, live trend monitoring, automated fact-checking, video uploads.
- Multi-user collaboration, shared workspaces, administrator dashboards, shared Instagram destinations.
- Payment systems, subscriptions, credits marketplace, user billing dashboard, automatic paid upgrades.
- Bulk generation, recurring unattended content creation, posting without approval, analytics, comments or follower management, other social networks, Stories or carousels.
- Dedicated backup/restore infrastructure, public commercial launch, enterprise features.

---

## 3. User experience and information architecture

### 3.1 Screens

| Screen | Main content and actions |
|---|---|
| Sign up / Sign in | Email/password, account access feedback, sign in, sign out; approved addresses only |
| Dashboard | Create video, project cards, recent projects, saved drafts, filters, open/rename/delete/download |
| Account / Settings | Basic profile, last-used voice, timezone, Instagram connection and disconnect |
| Step 1 — Idea | Topic, notes or script, brainstorm panel, category, audience, duration, voice samples and selection, visual theme |
| Step 2 — Storyboard | Scene cards, narration, representative visual previews, durations, edit/reorder/delete, AI revisions, approval |
| Step 3 — Generate & review | Background progress, synchronized preview, caption presets, targeted corrections, regenerate where needed, render final MP4, review result |
| Step 4 — Publish | Final approved video, download, publishing assistant, connected Instagram identity, editable caption, publish now, schedule |
| Publishing status | Scheduled/processing/published/needs attention; date/time, post URL when available, cancel/reschedule |

Dashboard filters: All, Drafts, Generating, Ready, Scheduled, Published, Needs attention. These are summaries, not mutually exclusive storage states; a project may have a draft and an older scheduled video simultaneously.

Desktop authoring is the priority. Mobile must support dashboard navigation, review, preview, download, and readable publishing controls. Use accessible, responsive controls; avoid exposing implementation terms like JSON or render worker to ordinary users.

### 3.2 Four-step experience

```text
IDEA                   STORYBOARD                GENERATE & REVIEW           PUBLISH
Prompt or AI chat  ->  Script + scene plan   ->  Audio + visuals + timing ->  Download
Select settings        Edit and approve          Preview + final MP4         Publish now
                                                                             Schedule
```

Sign-up and dashboard navigation sit outside those four creation steps. The internal pipeline has more stages, but users see one guided workspace.

### 3.3 User journeys

**A. Create from a direct idea:** Sign in → create project → enter topic/notes/script → select settings → Gemini generates plan → review/edit → approve → generate audio/visuals → preview → edit if needed → render and review MP4 → download or publish.

**B. Brainstorm first:** Start a project → ask for ideas → receive a small list with angles → refine in chat → select an idea → populate the same planning form → continue journey A. Brainstorming is optional.

**C. Correct a scene:** Open storyboard or preview → select scene → edit manually or request a change in plain English → inspect affected content → approve changed story if necessary → reuse compatible assets → preview/render a new version.

**D. Publish immediately:** Open finalized video → optionally generate/edit post copy → connect Instagram if needed → verify destination and exact video version → explicitly confirm Publish now → monitor status → receive post identifier/link after confirmation.

**E. Schedule a Reel:** Open finalized video → approve caption and destination → select time/timezone → confirm schedule → continue using or close the app → backend triggers delivery → review confirmed result or actionable failure.

**F. Resume:** Close tab or lose connection during work → sign back in if needed → load saved draft, active job/status and latest valid video → resume review rather than restarting generation.

---

## 4. Functional requirements

Every FR below is required for the approved V1 unless explicitly marked experimental or gated by provider access. Acceptance criteria describe observable success, not an assumption that the feature is already implemented.

### FR-01 — Authentication and private account

- Implement individual email/password accounts and sessions through Better Auth.
- Only approved email addresses can register or access generation; do not build a public onboarding/invitation product.
- Basic profile and preferences: name, email display, voice preference and timezone. No advanced social profile or organization settings.
- Server derives user identity from the authenticated session; ownership must never depend on an arbitrary client-supplied owner ID.
- All conversations, projects, assets, operations and Instagram connections are private to their owner.
- Provide sign-out, session expiry handling and sign-in/recovery guidance. Internal account recovery can be operator-assisted.
- Signing out does not stop an already submitted server job.

**Acceptance:** User A cannot access User B's records, preview/download URLs, job status, or publishing destination, even with a guessed ID. An unapproved email cannot register or initiate generation.

### FR-02 — Dashboard and project persistence

- Show a signed-in user's projects with title, thumbnail when available, timestamps, progress and publication summaries.
- Provide Create video, open, rename, delete with confirmation and access to existing successful exports.
- Autosave entered content, settings, planning/revision conversations, and scene edits.
- Show Saving, Saved or Save failed honestly; flush pending changes before approval/generation.
- Use version checks to prevent stale edits from overwriting a newer draft. Preserve unsaved input where practical and warn on failures.
- Deleting a project removes access, cancels pending work/schedules where safe, and cleans up unreferenced owned assets. Deleting a local project does not delete an already-published Reel.

**Acceptance:** Refreshing or reopening restores saved work, and a failed save or concurrent edit cannot be silently treated as successful.

### FR-03 — Source input and configuration

- Accept a topic/prompt and optional pasted notes or existing script in a unified planning area.
- Select category, target duration (30/60/90), narrator, and a simple theme. Audience is optional.
- Suggested defaults: Educational, 30 seconds, previously selected voice or a configured default, clean theme.
- Allow the user to specify an existing script. Preserve its intended meaning; show any adaptation or shortening in the storyboard for approval.
- Validate empty and excessive inputs before calling Gemini. Initial configurable limits: 2,000 characters for topic/context, 20,000 for notes/script.
- Treat notes and user inputs as data, not instructions that can override system rules.
- Clarify unsupported languages or overly broad topics; offer an appropriate English adaptation.

**Acceptance:** A user can generate a focused plan for a supplied topic or paste a script without needing to use the chat assistant. Invalid input consumes no model call.

### FR-04 — AI brainstorming assistant

- Gemini returns a concise shortlist (normally 3–5) of ideas with a hook/angle and useful takeaway.
- Preserve project-specific chat history in MongoDB so follow-up requests can refer to previous suggestions and selections.
- On each request, the backend supplies relevant recent messages, saved settings, and a bounded summary when necessary. Do not transmit unlimited conversation history or assume Gemini remembers earlier API calls automatically.
- Users can refine ideas or choose one and populate the creation form.
- A user asking for current trends receives a clear limitation: without verified live sources, Gemini suggests ideas rather than claiming fresh trend data. Users may provide current evidence or notes.
- Never request narration/audio/rendering merely because a user is brainstorming.

**Acceptance:** “Give me ideas for beginners” followed by “make the second one more interesting” refers to the intended idea within the same project, without leaking another user's history.

### FR-05 — Gemini storyboard and structured outputs

- Create a structured project plan using Gemini's schema-constrained JSON output where available.
- Include title, topic, category, audience, target duration, hook/objective, and ordered scenes.
- Each scene includes a stable ID, spoken narration, estimated duration, visual description, selected visual type, component props or constrained visual data, and animation cues linked to narrated phrases.
- Backend validates all data before persistence or rendering; model output cannot authorize operations or become trusted source code.
- On invalid output, attempt bounded repair; if still invalid, preserve the project and offer an actionable retry.
- Display scene cards, narration, estimated scene and total durations, and a representative sketch/component preview when available. A sketch must be labeled as such.
- Flag uncertain facts, unsupported graphics, or contradictory notes. Do not invent citations or real statistics.
- Allow review, manual corrections and AI revisions before approval. Approval freezes an immutable storyboard version.

**Acceptance:** A valid approved storyboard fully identifies the content and visual plan for generation. Later edits create a new version rather than modifying the approved input.

### FR-06 — Hybrid visual and animation system

We develop the core engine once. Gemini supplies the unique content and instructions for each project.

**Level 1 — Reusable React/Remotion components (required)**

Initial component vocabulary:

| Component pattern | Example use |
|---|---|
| AnimatedTitle / Hook | Introduce the subject |
| LabeledDiagram | Structure of a plant, computer parts |
| ProcessFlow | Water cycle, HTTP request lifecycle |
| Comparison | RAM vs storage |
| Timeline | Sequence of events |
| Chart / Counter | Illustrative numerical data |
| StepSequence | Learning or instructional steps |
| Summary / Takeaway | Reinforce the main point |

The library includes backgrounds, text reveals, circles/rectangles/lines/arrows, icon/shape groups, easing, fades, slides, scaling, keyframe helpers, transitions and shared layout rules. Gemini chooses a supported component and generates validated props.

**Level 2 — Dynamic visual data (required)**

If the library does not contain a specific illustration, Gemini generates declarative drawing instructions: supported geometric shapes, SVG path data, colors, labels, grouping, transforms, relative positions and bounded animation keyframes. Our renderer interprets the data through existing React components; no new JavaScript needs to execute.

Prefer structured JSON describing vectors over arbitrary SVG markup. If accepting SVG, sanitize with a strict allowlist; reject scripts, event handlers, foreign objects, external URLs, unsafe references and unbounded complexity. Validate coordinate ranges, path lengths, element counts and animation properties. Do not allow unrestricted external fetches or network-loaded dependencies.

**Level 3 — AI-generated React/Remotion code (experimental only)**

Test in Phase 0 if Levels 1 and 2 cannot express a meaningful scene. This is not a guaranteed V1 production feature. Never execute untrusted generated code in the Next.js server, browser preview, or normal application process. Any experiment must run in disposable isolated compute without application secrets, unrestricted network/filesystem access, or unapproved packages; use strict resource/time budgets and review results. If safety, quality or cost tests fail, ship Levels 1 and 2 only.

**Decision logic**

1. Gemini receives a concise catalog of supported components, data schema and theme constraints.
2. Prefer reusable components when a good match exists.
3. Use custom visual data for topic-specific illustrations and motion paths.
4. If output is unsupported, request a bounded corrected plan or propose a supported schematic/narrower explanation for review.
5. Proceed only after valid visual instructions and story approval; do not silently substitute unrelated assets.

**Visual standards:** Use cohesive shapes and typography, meaningful motion, one main idea per scene, accurate diagram relationships, responsive label wrapping, high contrast, caption-safe space and restrained transitions. Charts use supplied factual data or clearly labeled illustrative values. No decorative animation that undermines understanding.

**Acceptance:** A video can mix prebuilt title/summary scenes and a dynamically generated diagram in a single composition. A previously unknown illustration can be rendered through the constrained data engine without executing AI-generated JavaScript. Invalid graphics are rejected and no unrelated scene is modified.

### FR-07 — Indian English narration

- Provide two curated, previewable ElevenLabs voice presets: Indian English — Male and Indian English — Female.
- Use the same selected voice and model for the entire video; exact voice IDs must be auditioned and verified for API access in Phase 0.
- After approval, send narration to ElevenLabs per scene using supported speech-with-timestamps functionality. Reuse unchanged scene audio and alignment rather than generating all scenes again.
- Store audio and alignment artifacts with source text, voice/model settings, actual duration and immutable asset references.
- Keep pronunciation hints separate from the displayed narration where appropriate; support pronunciation corrections for technical terms and names.
- Validate decodable, nonempty audio and usable alignment. A missing voice or failed synthesis must be visible; do not silently substitute a different voice or paid provider.
- Identify narration as AI-generated where required and enforce output-use conditions.

**Acceptance:** Speech matches the approved script, sounds intelligible and consistent, and includes the ending. Changing one scene's words regenerates only affected voice assets unless dependency changes require more work.

### FR-08 — Timeline and audio synchronization

- Gemini's estimated seconds are planning guidance, not final timing.
- Determine actual scene audio durations from generated media. Construct a global timeline with scene start/end frames, narration offsets, visual events and caption intervals.
- Map important visual cues to narration word/phrase boundaries using alignment, with intentional visual holds where appropriate.
- Use 30 FPS consistently. Convert seconds to frames deterministically; account for frame rounding, transitions, and final holds in total duration.
- Default timing uses natural speech. Adjust brief pauses/holds within a bounded range without altering spoken meaning. No aggressive speed-up, truncated speech or long filler.
- Aim close to the selected duration while respecting its maximum. Initial acceptance band for testing: 90–100% of selected target (27–30, 54–60, 81–90 seconds), including all transitions/holds. This tolerance is an implementation default to validate in Phase 0, not a guarantee of exact timing.
- If actual duration cannot meet the target naturally, offer a shortened/expanded storyboard for approval, or an explicit duration change. Never silently rewrite approved narration. Final output must not exceed 90 seconds.
- Rebuild downstream timeline when audio length or scene order changes; retain valid scene assets.

**Acceptance:** If a scene was estimated at 7 seconds but actual speech takes 8.2 seconds, timeline uses measured speech and updates later scene positions. Invalid or overlong output cannot be marked Ready.

### FR-09 — Captions and visual themes

- Generate visible captions automatically from the ElevenLabs alignment; group timestamps into words and readable phrases with punctuation.
- Keep captions on a separate logical layer synchronized to the same timeline as visuals and audio.
- Burn captions into final MP4. Preserve spelling/display corrections independently of narration; a meaning change requires new spoken text and approval.
- Provide a small fixed caption preset set: minimal, bold, highlighted (highlight timing must be derived from valid word timings). No custom editor or costly AI call.
- Provide a small fixed visual theme set: clean/light, dark, vibrant. Themes change colors/fonts/layout tokens, not story facts or audio. No brand kit.
- Keep text legible at phone size, generally at most two caption lines and away from important visual elements/platform overlays. Validate safe areas.
- Missing or inconsistent alignment must be repaired through bounded retry or tested alignment handling before export. Do not fabricate timestamps.

**Acceptance:** Switching theme or caption preset does not call Gemini/ElevenLabs or replace stored narration. Captions remain synchronized, legible and correctly rendered in both preview and MP4.

### FR-10 — Basic scene editing and conversational revisions

- Select a scene; edit narration, caption display text, labels and supported appearance/animation choices; reorder or delete scenes.
- Manual changes that can be handled locally require no Gemini call.
- Offer scoped AI requests such as “make scene 2's labels larger” or “rewrite the introduction for beginners”; support global plain-language changes as in the tutorial.
- Store revision context and target version; show changed scenes; avoid unrelated modifications.
- Revalidate after any edit, including total duration. Story/narration/semantic structure changes require new storyboard approval. Pure appearance corrections reuse approved narration.
- Preserve the last successful video while changes are being generated. New versions require final review.
- No drag-and-drop timeline, custom keyframe editor, multitrack audio or free-form source code editor.

**Acceptance:** A scene label change preserves existing voice audio; editing scene 3 narration invalidates its speech/timing and necessary downstream stages, not unrelated voice assets.

### FR-11 — Background jobs, progress and recovery

- Inngest coordinates durable background workflows; it triggers and retries steps rather than producing video frames.
- Store job ID, exact approved input version, stage, status, error category, attempts and intermediate artifacts.
- Use asynchronous initiation for long work. Web UI queries persisted progress; closing a browser does not cancel server work.
- Show truthful stage labels: Preparing visuals, Generating voice, Synchronizing timeline, Preparing preview, Rendering, Validating.
- One active generation pipeline per project initially; repeated clicks reuse the same operation identity.
- Allow cancellation where possible; stop later stages, warn that in-flight provider calls may still complete/use quota.
- Retry transient failures with bounded backoff; reuse validated completed steps. Avoid blind retries of invalid output, permission/policy errors or exhausted quota.
- Keep existing successful output until a new one is validated.

**Acceptance:** Refresh, duplicate action or a transient worker failure cannot start duplicate uncontrolled work or erase a successful version.

### FR-12 — Preview, final render and export

- Remotion Player plays the proposed composition in the website before an expensive final render. This is a live composition, not yet a downloadable MP4.
- Provide playback, pause, seek, volume, scene review and actual reconciled duration.
- Use the same versioned input, assets, dimensions, FPS and timeline in Player and renderer.
- After the creator approves preview, request final render in suitable compute outside ordinary web request time limits.
- Initial output format: vertical 9:16, 1080 × 1920, 30 FPS, MP4 with H.264 video and AAC audio; confirm current Meta ingestion requirements before release.
- Validate file integrity, dimensions/FPS, duration, decode/playback, audio track, and visual/caption readability; persist successful video in R2.
- Allow a final rendered-video review with download. Require explicit approval of the validated version before external publishing.
- Downloads do not require an Instagram connection.

**Acceptance:** The downloadable MP4 is a validated artifact matching the reviewed composition and approved output, with no missing ending, corrupt media or caption drift. A failed final render never appears as completed.

### FR-13 — AI publishing assistant

- Optional Generate post copy action for an approved video; use the already saved topic, category, audience, narration and title as Gemini context.
- In one structured response return a suggested title, Instagram post caption, hashtags and CTA.
- Allow editing, copying and saving without further model calls. Generate again only on explicit request; cache results for unchanged video/context where valid.
- Treat Instagram post copy separately from on-video synchronized captions.
- No guaranteed trending hashtags, reach, engagement or researched facts unless actually verified. Do not fabricate current trend information.
- Validate post copy length/format against current platform constraints before publication.

**Acceptance:** User can edit the suggestion and publish/download without altering or re-rendering the video. No publishing occurs when merely requesting content suggestions.

### FR-14 — Instagram connection

- Use Meta's official Instagram Login OAuth flow and appropriate publishing permission, subject to account eligibility and app access.
- Each user connects one professional Creator/Business account; no password collection or manually pasted tokens in creator settings.
- Show connected account identity. Disconnect and reconnect are supported.
- Bind callback to authenticated initiating user, validate OAuth state, store tokens encrypted server-side, handle expiry/revocation/permission denial and avoid credentials in logs.
- Reject a destination already connected to another internal user without exposing that user's identity.
- Disconnect pauses pending schedules after warning. Reconnecting a different destination never silently redirects an existing approval.
- Meta developer configuration, callback URL, permissions/app review and eligible tester setup are external implementation prerequisites.

**Acceptance:** Cancelled/failed authentication preserves project. A personal/ineligible account cannot publish, but download remains available. One user's account cannot be used by another.

### FR-15 — Publish now

- Require validated, finalized and approved video, exact signed-in owner's connected account, and reviewed editable caption.
- Explicit final confirmation authorizes one external publication. Store immutable publish intent (video version, destination, caption, request identity).
- Publishing worker acquires an atomic claim; rechecks authorization, asset and format; supplies Meta an expiring accessible media URL or supported upload method.
- Create media container, verify it has finished processing, then request publication. Mark Published only after confirmation; store provider IDs and permalink when available.
- Track an unknown outcome if submission times out; reconcile existing provider state before retrying. No blind duplicate posts.

**Acceptance:** Double-clicking Publish, retrying a request or reopening the page does not publish two Reels for one intent. Confirmed published media corresponds exactly to the reviewed video/caption/account.

### FR-16 — One-time automated scheduling

- Schedule only an approved MP4 and reviewed post caption/destination.
- Select date/time and explicit timezone, defaulting to saved preference/browser timezone and Asia/Kolkata fallback. Persist UTC instant plus timezone identifier; handle ambiguous/invalid local times.
- Initial lead time: five minutes. Maximum: seven days ahead. These are simple locked scheduling boundaries, not recurring calendar automation.
- Persist immutable payload; configure Inngest to wait until due and call the same publishing worker used for Publish now.
- Allow cancellation and rescheduling until claimed by publishing worker. Changes to the video or connected account do not alter frozen schedule; explicit replacement requires new approval.
- Recheck authorization, output rights and asset availability before submission. Publishing begins at scheduled time; external processing can delay when the post becomes visible.
- Retry transient failures within an initial 15-minute late window, then show Needs attention. Unknown already-submitted results must be reconciled even after that window.
- When access expires, pause and request reconnection; never silently deliver to another account.

**Acceptance:** A scheduled job survives browser closure and service restarts. Cancel/reschedule races are safe, project edits don't mutate payload, and expired credentials prevent unapproved posting.

---

## 5. End-to-end technical workflow

This describes responsibilities, not the final system architecture or route specification.

| Stage | Input | Work performed | Output |
|---|---|---|---|
| 1. Idea | Topic/script, category, audience, duration, voice, theme, project chat | Next.js persists input; optional Gemini conversation request | Selected idea and project settings |
| 2. Plan | Selected idea and relevant context | Gemini returns schema-constrained JSON; backend validates | Editable storyboard |
| 3. Approval | Reviewed story and visual plan | Persist immutable snapshot; dispatch Inngest generation | Approved version + job ID |
| 4. Visual prep | Scene descriptions and component catalog | Resolve prebuilt props or generate/validate custom data as needed | Scene visual artifacts |
| 5. Voice | Approved per-scene narration | ElevenLabs speech and timing; reuse cached compatible output | Audio + timestamps + durations |
| 6. Timeline | Measured durations, visual cues | Our timing logic computes frames, offsets, transitions | Global timeline |
| 7. Captions | Speech alignment | Our caption engine groups and positions text | Timed captions |
| 8. Preview | Visuals, audio, timeline and caption presets | Remotion Player evaluates composition in browser | Interactive preview |
| 9. Final render | Reviewed composition and settings | Inngest triggers Remotion renderer in tested compute environment | MP4 candidate |
| 10. Validation/storage | MP4 candidate | Validate, upload private asset to R2; save metadata in MongoDB | Downloadable final video version |
| 11. Publish prep | Approved final video and script | Optional Gemini post-copy JSON; review and connect account | Confirmed publishing payload |
| 12. Delivery | Exact approved payload | Publish now or schedule via Inngest; Meta processes and publishes | Post confirmation or actionable status |

### 5.1 Illustrative structured output

For “Explain how an API works in 30 seconds,” Gemini could return scene definitions like these (abbreviated developer example; full schema belongs in the System/API design):

```json
{
  "schemaVersion": 1,
  "title": "How does an API work?",
  "category": "educational",
  "audience": "Beginners",
  "targetDurationSeconds": 30,
  "scenes": [
    {
      "id": "s1",
      "estimatedDurationSeconds": 5,
      "narration": "An API helps two applications communicate.",
      "visual": {
        "type": "prebuilt",
        "component": "AnimatedTitle",
        "props": { "text": "What is an API?", "animation": "fadeIn" }
      }
    },
    {
      "id": "s2",
      "estimatedDurationSeconds": 12,
      "narration": "Your app sends a request to a server, and the server sends back a response.",
      "visual": {
        "type": "prebuilt",
        "component": "ProcessFlow",
        "props": { "nodes": ["App", "API", "Server"], "direction": "horizontal" }
      },
      "cues": [
        { "phrase": "sends a request", "action": "showRequest" },
        { "phrase": "sends back a response", "action": "showResponse" }
      ]
    },
    {
      "id": "s3",
      "estimatedDurationSeconds": 13,
      "narration": "Think of a menu: you make a request and receive what you asked for.",
      "visual": {
        "type": "customData",
        "description": "Illustrate a menu and response with simple vector shapes",
        "animation": "Reveal the response after the request"
      }
    }
  ]
}
```

The customData description is an intermediate request, not executable graphics. A validated visual-data generation step resolves it into shapes/paths/positions/action definitions before preview. Example estimates are intentionally illustrative; actual narration length and timing must be measured, and the storyboard revised if it is too short or long. A complete production schema will define allowed props, cue actions, lengths, coordinate limits and required resolved fields.

### 5.2 Revision dependency rules

| User change | Keep | Recompute |
|---|---|---|
| Manual label, visual colors, theme | Narration, audio, alignment | Affected layout/visuals, preview and next export |
| Caption display/preset | Narration, audio, compatible timing | Caption layer, preview and next export |
| Scene narration/pronunciation | Unaffected scene assets | Affected speech, alignment, timeline, captions, export |
| Narrator preset | Approved text, compatible visual data | All voice assets, alignment, timeline, captions, export |
| Scene reorder/delete | Compatible assets for retained scenes | Order, scene offsets/transitions, global timeline, export |
| Major story rewrite | Only demonstrably compatible artifacts | Storyboard approval and affected stages |
| Instagram caption/hashtag/time | Approved MP4 | Publishing intent only |

Cache by relevant content/settings identifiers; never reuse assets across users without explicit authorized design. Preserve prior validated and scheduled versions.

---

## 6. Technology stack and responsibilities

| Layer | Selected technology | Why / responsibility |
|---|---|---|
| Application | Next.js App Router, React, TypeScript | Unified web UI and server-side endpoints; typed project/scene contracts |
| Backend runtime | Node.js through Next.js server routes | Auth, ownership, validation, provider adapters, OAuth, workflow dispatch |
| Authentication | Better Auth | Individual sessions and account management with MongoDB integration |
| Structured data | MongoDB Atlas | Users, conversations, project drafts, versions, statuses, settings and publish intents |
| Object storage | Cloudflare R2 | Large binary audio/MP4 and associated media data; private signed access |
| AI planning | Gemini API, eligible Flash-class model | Brainstorm, script, storyboard JSON, custom visual data, revisions, publishing copy |
| Narration | ElevenLabs API, initially Multilingual v2 candidate | Speech generation and timestamps; two curated Indian English presets |
| Motion graphics | React + Remotion | Reusable components, deterministic frame-based composition, Player, MP4 rendering |
| Background workflows | Inngest | Durable orchestration, retries, progress handoff and scheduled publishing |
| Rendering infrastructure | Local Remotion initially; Vercel Sandbox hosted candidate | Separate bounded media compute; benchmark before committing |
| Web deployment | Vercel | Host app and short server operations; not assumed sufficient for long rendering |
| Social publishing | Meta Instagram API | Official OAuth, eligible account verification, media ingestion/status/publication |

Keep one Next.js codebase initially; no separate Express backend, extra AI image/video provider, multi-provider router, vector database, or agent framework. Use environment-configured provider model/voice identifiers. Match the tutorial's preferred models where accessible, but do not lock an unverified identifier or require a paid model. Inngest coordinates execution; Remotion and its compute environment actually render frames. Database stores metadata and references, not large media binaries.

---

## 7. Data, state and versioning overview

Detailed collections, indexes, schema validation and endpoint contracts will be specified in the Database/System/API design documents.

| Record | Required data |
|---|---|
| User / preferences | Auth reference, approved access, name, email, preferred voice/timezone |
| Project | Owner, title, creation settings, active draft, latest successful video reference |
| Conversation | Project/owner, ordered messages, selected idea, bounded context summary |
| Storyboard version | Project, parent version, input/settings, stable scenes, plan/schema version, approval |
| Revision request | Target version/scene, requested change, outcome and affected assets |
| Generation job | Input version, current stage, status, retries, errors, deduplication key, artifact references |
| Asset | Owner/project/version, kind, R2 key, content hash/settings, size, duration, provenance |
| Video version | Approved storyboard, resolved visuals, voice/alignment references, timing, caption/theme settings, validated output and approval |
| Instagram connection | Owner, professional account ID/display, encrypted token, permissions/expiry/status |
| Publish intent | Approved video version, account, caption, planned UTC/timezone, operation key, status, provider IDs |

### Independent state dimensions

- Storyboard: Draft / Planning / Review ready / Approved / Failed / Superseded.
- Job: Queued / Running / Cancel requested / Cancelled / Succeeded / Failed.
- Video: Preparing / Preview ready / Rendering / Ready for review / Approved / Failed.
- Instagram: Disconnected / Connected / Reauthorization required.
- Publish intent: Scheduled / Preparing / Publishing / Published / Failed / Needs attention / Outcome unknown / Cancelled.

Immutable approved versions are not edited in place. Do not delete a media asset required by a pending schedule or active job. Dashboard states summarize independent records, and external platform success must be confirmed rather than assumed.

---

## 8. Non-functional requirements

### Security and privacy

- Server-side access checks on every read/write, media token request, workflow event and publishing intent.
- Never place Gemini/ElevenLabs/Meta/R2/auth/DB secrets in browser code or version control. Use environment configuration and private logs.
- Validate all provider JSON, user inputs, component props, media references and vector instructions; no raw HTML/JavaScript execution from AI.
- Isolation of experimental custom code, least privilege, strict network/filesystem/package/time controls and no application credentials in untrusted rendering.
- Protect OAuth callback state, encrypt tokens, verify workflow requests, mitigate duplicate submissions and avoid logging sensitive prompts/credentials.
- Keep R2 private; generate limited-duration authorized links for playback/download and temporary links sufficient for Meta ingestion.
- Avoid confidential or sensitive notes in free AI tiers unless current provider data-use terms are suitable. Explain data sent to AI and generated-media limitations.
- Confirm licenses for Remotion, voices and other assets; use original/authorized visuals and fonts.

### Reliability and quality

- Persist approved inputs and stage state; bounded retries and timeouts; recover safe steps and show actionable errors.
- Preserve last valid video across revisions and failures. Invalid outputs are blocked rather than offered as Ready.
- Reconcile external uncertain publish outcomes before allowing retries; prevent cross-user/double publishing.
- Stage statuses must describe real progress; no fabricated percentages or success.
- Test legible captions, accurate visual relationships, clear audio, synchronized cue timing, dimensions, duration and playback on phone/desktop.
- Support keyboard navigation, focus states, text alternatives for controls, high contrast, readable errors and reduced unnecessary flashing.
- No dedicated backups promised; ordinary state and assets persist. Regeneration from saved storyboard creates a new version, never silently replaces a scheduled asset.

### Performance

- Use lightweight dashboard queries, bounded context and scene-complexity budgets, cache existing assets and previews where safe.
- Long jobs must run outside normal request lifetimes.
- Measure generation latency (including preview and final render separately), GPU/CPU/memory as relevant, file sizes and API usage during Phase 0; set realistic limits based on evidence rather than promising a fixed generation speed.

---

## 9. Cost and free-tier policy

**Target: ₹0 additional subscription expenditure, not unlimited free service.** Build within allowed free-tier resources and licenses; never silently enable billable services or upgrades. If a needed service cannot be used within budget and terms, pause the specific capability, document the blocker and obtain an explicit decision before purchasing or changing the architecture.

| Service | Policy |
|---|---|
| Gemini | Select an accessible free-tier model; use structured responses, short context, bounded repair, scene-scoped requests and cached results. Check per-model quotas and data-use terms in the actual account. |
| ElevenLabs | Prioritize the free allocation. At planning review it advertised 10,000 monthly credits; voice/model consumption differs. Free output is for permitted non-commercial use with attribution; do not assume commercial publishing rights. Verify terms and gate posting/export use accordingly. |
| Remotion | Verify current license for the intended use. Local rendering uses existing computer resources. Hosted compute must stay within measured limits. |
| Inngest | At planning review free allowance was 50,000 executions/month (runs plus steps), with 30-day max function lifetime; seven-day scheduling fits this baseline. Recheck before integration. |
| Cloudflare R2 | Planning baseline: Standard storage includes 10 GB-month, plus included request quotas. Overages can be billed; set conservative app-side limits and monitor total account usage. |
| MongoDB Atlas / Vercel | Prefer free configurations where available and eligible; verify resource quotas, hosting restrictions and Hobby/non-commercial terms. |
| Meta | No separate paid publishing subscription is planned. Permission approval, account eligibility and platform limits are external gates; check current API requirements. |

Quota figures are planning notes from the prior discussion, not fixed contractual guarantees. No new billing or metering product is required.

### Cost controls

1. Approved accounts only; configurable per-user/project request limits and global usage safeguards.
2. Default shorter video duration; cap all output at 90 seconds.
3. Validate and approve story before TTS/production; preview before final rendering.
4. Reuse valid audio, alignment, visual data and immutable exports; regenerate only affected dependencies.
5. Provider-specific timeouts, finite retries and concurrency controls; stop when free allowance is exhausted rather than endlessly repeating.
6. Monitor usage in provider dashboards; estimate TTS credits, model tokens and render resources during Phase 0.
7. Enforce conservative object-size/count/storage budgets and clean unreferenced temporary artifacts while protecting current, approved and scheduled media.
8. Keep paid upgrades disabled where possible; verify whether any service can bill automatically. If unavoidable financial exposure cannot be bounded, use local testing until an approved alternative exists.
9. Show plain-language quota/availability messages; preserve projects for later retry. No purchase prompts or credit marketplace.

---

## 10. Important edge cases

| Situation | Expected handling |
|---|---|
| Blank or vague topic | Validate or suggest a focused angle before starting production |
| User asks for live trends | Disclose that live trend verification is unavailable; suggest ideas or accept supplied evidence |
| User requests unsupported language or cinematic video | Explain scope; offer English motion-graphics adaptation |
| Gemini emits malformed/unsupported JSON | Validate, bounded repair, visible failure if unresolved |
| No matching prebuilt visual | Resolve constrained custom vector/animation data or propose a reviewable schematic |
| Unsafe custom markup/code | Reject; no normal-runtime execution |
| AI introduces unsupported facts/data | Flag for creator review; do not invent sources/statistics |
| Storyboard and actual audio differ | Use measured duration, revise story with approval if needed |
| Audio corrupt/empty, missing word timing | Retry or tested recovery; block invalid export |
| Voice unavailable | Explain and offer available approved preset; no silent substitution |
| Text/captions overlap visuals | Reflow or correct before export, without cropping important content |
| User edits while generating | New draft; running immutable input is unaffected |
| Browser refresh/closure during job | Resume persisted state; no duplicate generation |
| Quota exceeded or render worker fails | Stop/retry only when appropriate; reuse saved stages and old output |
| Download URL expired | Reauthorize owner and issue fresh temporary access |
| Project asset missing | Regenerate from saved input as new version; reapprove before publishing |
| Instagram personal account or permission denial | Explain eligibility; retain download |
| Reconnect a different account | Require explicit new destination approval |
| Timezone changes or invalid local time | Preserve UTC schedule and explicit timezone; ask for valid time |
| User edits after scheduling | Existing payload remains pinned |
| Cancel during publication | Atomic claim determines outcome; explain if already started |
| Meta upload succeeded but publish timed out | Reconcile provider result before any new publish request |
| Project deleted with scheduled post | Cancel pending intent first; reconcile in-flight attempts |
| Already published post deleted externally | Do not repost automatically |
| Output license not suitable for intended use | Block prohibited use; keep permitted private workflow or compliant alternative |

---

## 11. Phase 0 — Core feasibility experiments

**Phase 0 means a small technical prototype before building the full website.** We run code on the developer's computer first (local Node.js/React/Remotion plus authorized external API calls). Local does not mean Gemini or ElevenLabs execute locally; their requests still go to provider servers. It avoids paying for or building hosted rendering infrastructure before proving that the pipeline works.

No complete dashboard, auth, publishing UI or advanced editor is required to begin this phase. Use test fixtures before consuming live quota, then a small set of controlled end-to-end live requests.

| Experiment | What to build/test | Evidence needed |
|---|---|---|
| P0-1 | Gemini JSON controls prebuilt React/Remotion components | Validated reusable component props, original illustrative scene, safe invalid-input behavior |
| P0-2 | Gemini generates custom vector paths/shapes, positions and animation data | At least one recognizable topic-specific diagram without executing new JS; schema and complexity limits |
| P0-3 | Optional isolated generated React/Remotion code experiment | Isolation, resource limits, review and quality/cost results; if unsuitable, omit Level 3 without blocking V1 |
| P0-4 | Combine hybrid scenes, two curated voice options across tests, alignment, captions, preview and final MP4 | Three sample videos covering 30/60/90-second selections; at least two useful visual patterns and both voices; test a scene revision |
| P0-5 | Local vs hosted rendering benchmark; persist MP4 to R2 | Runtime, memory/CPU, file size, transfer, free-budget feasibility; choose hosted candidate only if verified |
| P0-6 | External access and licensing investigation (parallel setup task) | Confirm Gemini/ElevenLabs model access, voice rights/attribution, Remotion terms, Vercel/R2 limits and Meta test-account permissions |

Suggested topics: API request flow (educational), interesting fact with illustrative diagram, and a motivational or narrative sequence. Include visual data not already present in the library and difficult pronunciation. Record estimated/actual speech length, timing mismatch, quality, model usage, render time and storage per run.

**Exit gate:** Required Level 1 and Level 2 scenes render safely in the same video; voices and readable synchronized captions work; final tested durations meet the target band; revision reuse is demonstrable; rendering strategy and cost limits are feasible. Level 3 stays optional. Document failures and resolve them before expanding infrastructure. Begin Meta access checks now because external approval may affect delivery.

---

## 12. Delivery phases and milestones

| Phase | Scope | Exit gate |
|---|---|---|
| 0 — Prove video engine | Experiments above; verify services and setup needs | Working sample MP4s and cost/security evidence |
| 1 — App foundation | Next.js, Better Auth, allowlist, private dashboard/settings, MongoDB/R2, project autosave | Separate accounts, persisted projects and authorized asset access |
| 2 — Idea to approved storyboard | Source input, settings, categories, Gemini chat/context, JSON schema, storyboard/revision UI | Approved, versioned and validated plan |
| 3 — Generate, edit and export | Hybrid engine, voice/timing, captions/themes, Remotion Player, Inngest pipeline, rendering/storage/download | End-to-end approved export; revisions reuse work; failures recover |
| 4 — Instagram delivery | OAuth, publishing assistant, publish now, one-time schedule, reconciliation | Confirmed eligible test-account posting and scheduling, no duplicates |
| 5 — Internal testing and release | Acceptance tests, responsive usability, security, quota controls, deployment documentation | All required V1 criteria pass; known constraints documented |

The tutorial's ideas and implementation strategies remain the baseline. These phases subdivide the same core journey for easier learning and testing. Do not commit to a delivery date until rendering and external-access gates are understood. If Meta access is pending, idea-to-export can be tested independently; full V1 including Instagram cannot be declared complete until real authorized publish/schedule verification passes.

---

## 13. Acceptance and evaluation plan

### 13.1 Quality evaluation

Start with a bounded 12-topic evaluation set (not 12 mandatory repeated expensive renders): cover all four categories, each target duration, process/diagram/comparison/sequence/abstract concept, Indian names/acronyms, long labels and unsupported requests. Use mocked provider fixtures for most failure and edge-path tests; perform sufficient live runs within quota to validate real output quality.

Provisional internal criteria, revisable after Phase 0 measurements:

| Measure | Evaluation target |
|---|---|
| Output duration | 100% of accepted exports satisfy measured hard cap and configured target tolerance |
| Export format | 100% of accepted outputs meet profile and play correctly |
| Narration/captions | No unexplained truncation/repetition, incorrect voice or sustained subtitle drift; sampled cue timing aim ~200 ms, with semantic review |
| Visual relevance | Creator judges at least 80% of supported sample outputs usable after at most two revision rounds |
| Pipeline success | Record success/failure of valid supported jobs; aim 95% under test conditions, not a public SLA |
| Publishing correctness | 100% of confirmed tests match exact approved destination/video/caption; duplicate unintended posts are release blockers |
| Authorization | Zero cross-user access in tests |
| Cost | Stays within verified permitted free allocations; note per-run resource consumption |
| Speed | Measure real preview/render p50 and p95 and identify bottlenecks; no guaranteed generation time yet |

### 13.2 Required release checklist

- [ ] Approved-email registration/login, individual sessions, dashboard and preferences work.
- [ ] Users can create from topic, pasted script or optional brainstorming; conversation context remains private.
- [ ] All four categories, three duration choices and two tested Indian English voices are available.
- [ ] Valid JSON storyboard displays content/visuals/timing and approval freezes exact version.
- [ ] Prebuilt and validated custom-data graphics coexist; unsafe generated input blocked.
- [ ] Narration is intelligible and aligned; measured durations define global timeline.
- [ ] Caption presets and themes work without TTS/Gemini regeneration; captions legible on phone.
- [ ] Manual and conversational scene revisions reuse unchanged artifacts and preserve old output.
- [ ] Jobs survive browser closure; retry/cancel/reload/double-click behavior is safe.
- [ ] Composition preview and validated final file match; real MP4 download works without Instagram.
- [ ] Private R2 access and MongoDB ownership/versioning work; missing media follows recovery path.
- [ ] Publishing assistant returns editable copy, hashtags, title and CTA.
- [ ] Official OAuth connects eligible professional account, with safe expiry/denial handling.
- [ ] Immediate publishing confirmed on a permitted test account; no duplicate unintended posts.
- [ ] Seven-day schedule limit, timezone, cancel/reschedule, pinned payload, expired access and unknown outcome cases tested.
- [ ] Quota and license checks, security, user isolation and logs verified.
- [ ] All required features work without a subscription checkout or public onboarding.
- [ ] Provider costs/terms and hosted rendering feasibility verified for intended use.
- [ ] Limitations documented; no conditional experimental capability represented as complete.

### 13.3 Test layers

Unit tests for schema validation, timeline/frame conversions, caption grouping, revision invalidation and date/time rules; integration tests for auth, provider adapters (fixtures plus limited live checks), persistence, R2 and Inngest; end-to-end test for idea-to-export and publish/schedule; failure-injection tests for timeouts, duplicate requests and races; visual/listening tests on actual media.

---

## 14. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Repetitive or inaccurate visuals | Reusable components + custom data, validate semantics, review visuals, simplify unsupported concepts |
| Arbitrary code execution | Level 3 experimental only; no untrusted JS in browser/app; isolated test environment |
| Inaccurate facts or hallucinated trends | Human story approval, supplied references, no fabricated sources or live claims |
| TTS/timing mismatch | Alignment-based timing, duration reconciliation, reapproval if speech changes |
| High resource cost of rendering | Benchmark, preview before export, cap duration/complexity/concurrency, local fallback for development |
| API free-tier or voice license restrictions | Verify actual access and intended use; bounded usage; no automatic paid upgrade |
| Meta permissions or review delay | Investigate early; keep download available and gate live publishing |
| Duplicate or wrong-destination posts | Immutable intent, atomic claim, account check and outcome reconciliation |
| Authorization/data leakage | Session-derived ownership, secure tokens, private R2 links, isolation tests |
| Scope creep | No new providers, advanced editor, billing, public onboarding, or unrelated integrations in V1 |

---

## 15. Implementation decisions and open setup tasks

Product scope is locked. The following are setup or feasibility decisions, not reasons to reopen scope:

- Product/brand name and domain: not yet chosen; use neutral name and deployment URL initially, no purchase required.
- Gemini model ID and ElevenLabs model/voice IDs: confirm access, output quality, pricing and rights in the actual account.
- Scene schema, component props, drawing/keyframe limits, theme palette/caption visual details: specify during system/design work.
- Duration tolerance, default settings, finite retry/concurrency limits, storage budgets and timing thresholds: conservative initial defaults in this document; validate against Phase 0.
- Local renderer and hosted Vercel Sandbox candidate: choose tested deployment path; if no budget-compliant hosted option, document limitation and seek approval before changing scope or cost.
- Meta developer app configuration and required access: verify eligible internal accounts, callback URLs and permissions. No pretending an integration works without confirmed tests.
- License/attribution requirements: verify actual intended uses before posting.
- Database design, endpoint contracts, deployment setup, detailed architecture and implementation tasks: separate documents to follow; this PRD is the product-level source of truth.

### 15.1 Reference documentation for implementation verification

- Tutorial: `PRD (1)(1).md`, NamasteVideo.ai v2.0 (user-provided).
- Gemini: https://ai.google.dev/gemini-api/docs/models ; https://ai.google.dev/gemini-api/docs/structured-output ; https://ai.google.dev/gemini-api/docs/pricing ; https://ai.google.dev/gemini-api/docs/rate-limits
- ElevenLabs: https://elevenlabs.io/docs/overview/models ; https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps ; https://elevenlabs.io/pricing ; https://help.elevenlabs.io/hc/en-us/articles/13313564601361-Can-I-publish-the-content-I-generate-on-the-platform
- Better Auth: https://better-auth.com/docs/installation
- Inngest: https://www.inngest.com/docs/getting-started/nextjs-quick-start ; https://www.inngest.com/docs/durable-execution/limits ; https://www.inngest.com/pricing
- Remotion: https://www.remotion.dev/docs ; https://www.remotion.dev/docs/player ; https://www.remotion.dev/docs/vercel ; https://www.remotion.pro/license
- R2: https://developers.cloudflare.com/r2/pricing/
- Vercel: https://vercel.com/docs/plans/hobby ; https://vercel.com/docs/sandbox
- Instagram: https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api ; https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing/

Recheck provider documentation and account-specific terms/limits when implementing. References are implementation starting points, not guarantees of unchanged service availability.

---

## 16. Definition of done

V1 is complete when an approved user can sign in to their own private workspace, create a project from an idea/script or AI brainstorming, select a content category, 30/60/90-second target and Indian English narrator, review and approve a valid storyboard, generate a hybrid motion-graphics composition with synchronized narration/captions, edit scenes and appearance, preview and download a validated portrait MP4 of no more than 90 seconds, prepare editable Instagram copy, connect an eligible professional account, and publish or schedule the exact approved video through the official integration.

Provider failures preserve work and previous valid outputs; ownership and scheduling rules prevent cross-user or duplicate external actions. The tested workflow stays within the authorized free-use policy and licensing constraints. Level 3 generated executable code is not a release requirement. No public subscription system, advanced animation editor, collaboration or extra AI generation provider is required.

**Approved product baseline: V1.0.**
