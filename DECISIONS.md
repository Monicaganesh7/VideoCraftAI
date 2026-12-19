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
