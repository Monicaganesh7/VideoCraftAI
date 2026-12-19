# VideoCraft AI — Project status

Updated 2026-12-19 on `feature/p0-foundation`.

## Current stage

P0 Foundation is implemented and tested locally, pending human review. The approved VideoCraft AI pipeline design is present and tracked. The existing deletion of the older `documents/AI_Video_Generator_PRD_V1.md` was present before implementation. No implementation commit or push was made.

| Milestone | Status | Exit evidence |
|---|---|---|
| P0 Foundation | Ready for review | Versioned contracts, fixture preflight, local manifests and storage, review and explicit approval, reproducible tests |
| P1 Visual skeleton | Pending authorization | Fixture MP4, vector validation and layout inspection |
| P2 First live slice | Pending | Live 30-second API-flow video, QA and usage report |
| P3 Quality and flexibility | Pending | 60/90-second samples, both voices, themes/presets, evaluation and revision reuse |
| P4 Recovery and findings | Pending | Failure/resume tests, resource measurements, hosted feasibility and findings report |

## Implementation and verification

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

## Manual verification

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

## Limitations and next action

P0 provides schema contracts for downstream media. The sample scene durations are estimates. No speech, alignment, frames, media validation or rendering was performed. The vector contract currently accepts bounded circles and labels. The interpreter and expanded vector vocabulary belong to P1. Provider access, voice rights, quota, media quality, recovery after abrupt process termination and hosted feasibility remain unverified. A hard process termination can leave a writer lock requiring operator inspection. Review P0 before authorizing further work.
