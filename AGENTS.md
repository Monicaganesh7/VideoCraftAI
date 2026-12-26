# VideoCraft AI — Agent instructions

## Workflow
- Use one chat per major milestone, including its debugging. Work only on the assigned scope. Stop for owner review before advancing.
- Read `CURRENT_TASK.md`, check Git status and verify the relevant code. Use `dev` for full-stack milestones (D055). Preserve existing work. Commit or push only with explicit owner approval.
- Read only relevant sections of `PROJECT_STATUS.md`, `DECISIONS.md` and the designs in `documents/`. The PRD governs product scope and the pipeline design governs engine implementation. Report missing or conflicting requirements before affected edits. Obtain permission to change approved documents.
- Share a short plan before editing. Reuse verified context, group independent checks and allow long commands time to finish.
- Update `CURRENT_TASK.md` before ending or handing over work. Record branch, progress, pending work, blockers, tests, approvals, spending reservations and next action. Update `PROJECT_STATUS.md` and append meaningful decisions to `DECISIONS.md`.

## Architecture and verification
- Extend the existing Next.js App Router application and standalone Node.js/TypeScript pipeline in one package. Reuse existing modules, runtime schemas and inferred types. Follow approved Stitch designs. Pin compatible dependencies and include the lockfile in approved dependency changes.
- Inspect only relevant files in the read-only tutorial repository `C:\Users\monic\Downloads\namaste-video-ai-dev`. Adapt compatible logic where licensing permits.
- Run focused tests during development. Before milestone acceptance, run the full relevant suites, type checks, documented verification commands and production build for web changes. Report changed files, exact commands and outcomes, failures, gaps, decisions and next action.

## Safety, data and cost
- Default to offline fixtures and zero additional subscription spending. Require explicit approval for live calls, paid resources, upgrades and publishing. Verify access, licenses, quotas, pricing and remaining budget first.
- Preserve provider and model restrictions, daily limits, scoped one-use permits, exact paid quotes and spending caps. Keep unresolved charges reserved. Never automatically retry or fall back after an ambiguous billable request.
- Never commit secrets, real environment files, private inputs or generated runs/media. Use placeholder-only `.env.example`; redact diagnostics. Do not print secret values.
- Validate all external/model data; never execute AI-generated JavaScript in the normal runtime. Required visuals are trusted components and constrained declarative vectors; isolated generated-code experiments are optional and require separate approval.
- Use stable IDs, versioned schemas, canonical hashes, explicit human approval, immutable approved artifacts and dependency-aware reuse. Prevent path traversal; use atomic writes and one writer per run. Reject invalid references/cues rather than guessing.
- Actual decoded audio drives timing. No fabricated alignment, silent voice substitutions or unapproved narration changes. Rendering must be deterministic and must not call AI providers.
- Preserve prior successful artifacts; use bounded recovery and avoid repeating valid speech. Do not silently retry ambiguous billable requests.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
