# VideoCraft AI — Agent instructions

## Source of truth
Before editing, inspect the repository and read `documents/VideoCraft_AI_PRD_V1.md`, `documents/VideoCraft_AI_Pipeline_Technical_Design_V1.md`, `PROJECT_STATUS.md` and `DECISIONS.md`. The PRD controls product scope; the pipeline design controls prototype implementation. If documents conflict or are missing, report the issue before making affected changes. Do not rewrite approved documents without permission.

The permanent tutorial reference is `C:\Users\monic\Downloads\namaste-video-ai-dev`. Treat it as read-only and inspect only the files relevant to the assigned milestone. Adapt compatible logic where licensing permits, prioritizing VideoCraft AI's finalized requirements, existing pipeline and approved Stitch designs.

## Workflow
- Work directly on main. Commit and push only with explicit owner approval.
- Work only on the explicitly assigned milestone. Present a short plan before editing. Preserve existing work; do not scaffold a second app.
- Use standalone Node.js/TypeScript for the local prototype. Pin compatible dependencies and commit the lockfile. Prefer simple modules and runtime schemas with inferred types; avoid unnecessary frameworks.
- P0: contracts, config, manifests, local artifact store and fixture CLI. P1: visual engine and fixture rendering. P2: authorized live Gemini/ElevenLabs integration. P3: quality/revisions. P4: recovery and findings. Do not advance automatically.
- Defer Next.js dashboard, authentication, MongoDB, R2, Inngest and Instagram integration until their designated stages. Hosted feasibility checks belong to P4, not P0.
- Run relevant tests, type checking and documented commands. Report exact results, failures, changed files and remaining limitations. Never claim unrun tests passed. Update PROJECT_STATUS.md and append meaningful decisions to DECISIONS.md. Explain important changes in simple English. Do not commit or push without user approval.

## Safety, data and cost
- Target zero additional subscription expenditure. Fixture mode is default; no live provider calls, paid upgrades, billable resources or publishing without explicit authorization. Check quotas, licenses and access before live tests.
- Never commit secrets, real environment files, private inputs or generated runs/media. Use placeholder-only `.env.example`; redact diagnostics. Do not print secret values.
- Validate all external/model data; never execute AI-generated JavaScript in the normal runtime. Required visuals are trusted components and constrained declarative vectors; isolated generated-code experiments are optional and require separate approval.
- Use stable IDs, versioned schemas, canonical hashes, explicit human approval, immutable approved artifacts and dependency-aware reuse. Prevent path traversal; use atomic writes and one writer per run. Reject invalid references/cues rather than guessing.
- Actual decoded audio drives timing. No fabricated alignment, silent voice substitutions or unapproved narration changes. Rendering must be deterministic and must not call AI providers.
- Preserve prior successful artifacts; use bounded recovery and avoid repeating valid speech. Do not silently retry ambiguous billable requests.

## Completion report
State milestone, implementation summary, files changed, commands/tests and actual outcomes, blockers, decisions, and recommended next step. Stop at the milestone boundary for human review.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Tutorial Source Reference

Reference path:
C:\Users\monic\Downloads\namaste-video-ai-dev

For each milestone:
- Inspect only the relevant tutorial implementation files.
- Prefer adapting compatible logic where licensing permits.
- Follow VideoCraft AI's finalized documentation and designs.
- Treat the tutorial repository as read-only.
- Do not copy the entire tutorial into our project.
- Avoid unnecessary dependencies and architectural changes.
- Preserve our existing video generation pipeline.
