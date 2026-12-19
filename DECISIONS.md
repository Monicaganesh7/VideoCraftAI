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
