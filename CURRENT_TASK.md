# F12 — Private storage and media access

27 December 2026 · dev · Uncommitted. The owner accepted F11 scene and global revisions, restoration, approval persistence and reapproval. Live free-form AI revisions remain pending. F12 is ready for offline owner review. Preserve the earlier F09 and F10 review gaps.

Migration 009 adds private assets, scoped grants, replay protection and usage counters. The server stages immutable attempt keys, uses conditional R2 writes and verifies readback before readiness. Recover uncertain uploads by reading the same attempt. V05 keeps local voice samples and issues ten-minute project grants. The Worker checks session, grant, live parent, rights and purpose on each range through signed internal authorization. Final download requires matching reviewed output, render spec hash and passing QA. The future video producer must supply these fields. Storage uses a 128 MiB object limit and conservative deployment ceilings of 1 GiB, 10,000 writes and 100,000 reads. Uncertain operations retain reservations.

Changes cover .env.example, scripts/ideas-setup.ts, src/db/schema.ts, src/projects/{setup,http}.ts, src/storage/{assets,r2,grants,gateway,authorize}.ts, app/api/internal/media-authorize/route.ts, workers/media/index.ts and tests/db/projects.test.ts. The F11 fixture calls now pass empty context arrays. The full suite needed an isolated cleanup fixture and a fresh foreign owner. Corrected optional MongoDB metadata and added a usage index.

Passed node --conditions=react-server --test --test-name-pattern=F12 tests/db/projects.test.ts (2/2), npm.cmd test (63/63), npm.cmd run test:db (58/58), npm.cmd run test:auth (9/9), npm.cmd run typecheck, npm.cmd run build and git diff --check.

Next action is owner review. Hosted verification requires separate authorization, account quota and cost checks, private bucket and Worker bindings, same-origin routing and secret configuration. Use npm.cmd run ideas:setup -- --media only on approved data. Check actual signed uploads, range streaming, voice forwarding and revocation before enabling. Production media cleanup and video producer integration remain pending. No paid calls, live writes, dependencies, deployment, F13, commits or pushes. Ledger remains $0.040221 committed and $0.059779 available with no new reservation.

## Historical F11 handoff
# F11 — Storyboard revisions, history and approval

**26 December 2026 · dev · Uncommitted.** Starting checkpoint 249fd63 matched origin/dev. F10 owner feedback led to single-line Delete and separate generation diagnostics. The recorded browser checks passed. Final owner sign-off, manual drag and keyboard focus order remain unconfirmed. F09 automatic visual acceptance remains pending.

F11 adds S09 revision jobs, source-bound conversation history, candidate review and explicit Apply or Restore with replacement confirmation. The offline planner accepts light/dark tone and exact narration replacements by scene or across the storyboard. Ambiguous or invalid output requires clarification. The fixture exercises planner validation without a live Gemini integration. Production free-form AI revisions and live quality evaluation remain pending.

The standalone storyboard-approvals endpoint binds explicit approval to the saved draft revision and hash, plan and story hashes, owner and time. It freezes edited content as an immutable version. Only matching story hashes allow visual inheritance. Approval does not start generation. Migration 008 upgrades validators and replaces the unique job index with a verified partial unique index for job-created versions. Run setupReviews only against disposable data until separate authorization for deployment.

Owner review should cover scope, clarification, history, replacement cancellation, approval after edits and mobile layout. Stop here for review. No F12 work, paid calls, live writes, dependencies, commits or pushes authorized. Settled spending remains $0.040221 committed and $0.059779 available. No new reservation.

﻿## F11 verification

The focused database check used `node --conditions=react-server --test --test-name-pattern=F11 tests/db/projects.test.ts`. Corrected fixture setup, the project write fence and the optional permit field in the job validator. The expanded test exceeded the shared limit, so the scope and cue checks now exercise the validator directly. Final `npm.cmd test` passed 63/63, `npm.cmd run test:db` passed 56/56, `npm.cmd run test:auth` passed 9/9. `npm.cmd run typecheck`, `npm.cmd run build` and `git diff --check` passed. The production browser check `node --conditions=react-server runs/f11-ui.mjs` passed with disposable MongoDB and Edge at 1440, 390 and 320 px. The F10 production regression ran successfully with `node --conditions=react-server runs/f10-ui.mjs` on the same build.

## Historical F10 handoff — Storyboard review and manual scene editing

**26 December 2026 · dev · Uncommitted.** F10 implementation is ready for owner review. The starting checkpoint was F09 commit `957bbf4`. F09 automatic visual quality acceptance remains pending for final integration.

The Storyboard workspace shows the working copy after explicit Apply. It supports combined narration, scene selection, narration blocks, headlines, labels, appearance and motion controls, reordering and confirmed deletion. Estimates are read-only. P07 saves the complete working plan with expected revision. It rejects unsafe structure, invalid references, unknown or duplicate scene IDs and removal of the final scene. A missing phrase can persist as an issue on an incomplete working copy. Strict candidate and engine validation still require resolved cues.

Autosave debounces by one second, serializes writes and checks the saved revision after an uncertain response. Compare copies on conflict before choosing one. The editor allows replacing the remote copy only for the same source. Tab recovery is scoped to owner and project. Invalid field values that fail structural checks stay in memory until corrected.

**Owner review**. Apply an offline fixture, edit narration and labels, check total duration and combined narration, then reload. Reorder with drag or keyboard buttons. Cancel and confirm removal, check the last-scene guard and correct a missing cue. Compare conflicting changes in two tabs. Review the mobile panels and original immutable version.

No paid calls, live database changes, new dependencies, F11 or F16 work. The settled ledger remains $0.040221 committed and $0.059779 available. No further generation, commit, push or merge is authorized. Stop for owner review.

## F10 owner review fixes

Delete now keeps its icon and label together beside long scene headings. Earlier generation failures appear in collapsed diagnostics with the source revision, message, code and correlation ID. Working draft issues remain visible in their own alert and clear when corrected.

Focused checks passed with `node --test tests/storyboard-autosave.test.ts` (2/2) and `node --conditions=react-server runs/f10-review.mjs` against the production build and disposable fixtures. The browser verified current and previous failure labels, diagnostic access, reload and cue correction. Delete stayed on one line at 320, 390, 541, 768, 851, 1024 and 1440 px. Review captures are under ignored `runs/f10-ui/review-*.png`.

Next action is owner review on dev. Defer a sticky scene preview and beginner-friendly motion labels to final UI refinement. No paid calls, live writes, new dependencies, F11 work, commits or pushes. The settled ledger remains $0.040221 committed and $0.059779 available.

## F10 verification

`npm.cmd test` passed 63/63, `npm.cmd run test:db` passed 55/55, `npm.cmd run test:auth` passed 9/9. `npm.cmd run typecheck`, `npm.cmd run build` and `git diff --check` passed. The production browser check `node --conditions=react-server runs/f10-ui.mjs` passed using offline fixtures and disposable MongoDB. Desktop and 320/390 px screenshots are under ignored `runs/f10-ui`. Keyboard button reordering was exercised through button activation. Manual drag and keyboard focus order remain owner review items.

## F09 historical handoff

## Settlement complete · 26 December 2026

The owner approved settlement of the latest Terra charge. Fresh Atlas verification matched the job, single attempt and outbox dispatch, quote hash, configured key, generation, observation and three prior settled holds. Two preliminary read-only checks failed because the prior-hold query used an empty ID filter. The corrected query confirmed the open ledger at $0.065089 committed. The operator command verified fresh provider metadata and settled once.

The command completed successfully.

```powershell
npm.cmd run storyboards:settle -- job_f964934e-d4dc-43ac-bf1e-819f0ca68e05
```

The $0.034809 hold settled at $0.009941, releasing $0.024868. The $0.10 ledger now has **$0.040221 committed and $0.059779 available**. All four Terra holds are settled. Preserve any uncertain reservations. Paid mode stays disabled and the permit and daily slot remain consumed. No generation, new permit, experiment or F10 implementation occurred.

## Future storyboard reliability

See D117 and the tutorial review in PROJECT_STATUS.md. Use the same validated target/action rules for diagnostics and future repair guidance. Preserve stable IDs, premium visuals and full validation. The production design permits at most one budgeted schema repair. The evaluation remains closed. This session changed only the three project records. The settlement command and `git diff --check` passed.

## Next milestone

F10 can begin offline after owner direction. Reuse the existing review screen and explicit Apply. Implement manual editing through P07 with stable IDs, revision checks, autosave and shared validation. See the F10 readiness review in PROJECT_STATUS.md and D116. Preserve the pending visual checks for integration. No further experiment, commit or push is authorized.

## Final Terra evaluation · 26 December 2026

Atlas showed five storyboard jobs and three settled paid holds before the new request. The timing release of $0.023660 supersedes the historical balance below. No revised prompt request existed. Owner approved one $0.034809 evaluation on Water Cycle Test revision 7. The permit and daily paid slot were consumed. No further live use or settlement is authorized.

The one dispatch completed with HTTP 200 and stop. Usage confirmed $0.009941. Before settlement the ledger held $0.065089 with $0.034911 available. Total verified charges are $0.040221. The last recorded $1 key balance was $0.959779. Paid mode remains disabled.

The saved response fails scene 4 validation. The ProcessFlow arrow uses trace where a label requires focus. The full silent preview is blocked. No candidate was saved. Keep the earlier candidate and hold Apply. The updated prompt has an offline quote of $0.035037, above the available balance. No retry. See D115.

The nine-frame review in `runs/f09-diagnostic-review.png` showed a visible heat trace, vapor and droplet focus, readable captions and intact headings. The vapor label has low contrast. The evaporation diagram still reads downward as a sequence of states. Scene 4 remains unrendered.

Final verification passed with `npm.cmd test` (61), `npm.cmd run test:db` (54), `npm.cmd run test:auth` (9), `npm.cmd run typecheck`, `npm.cmd run build` and `git diff --check`. The production UI check used the earlier saved candidate. Changes this session were the planner prompt, paid prompt assertions and three handoff documents. Private evidence and diagnostic scripts are under ignored runs. No commit, push, merge or F10 work.

The closure check `node --conditions=react-server --test tests/db/storyboards-settlement.test.ts` passed 3/3 on disposable MongoDB. Offline receipt comparison and `git diff --check` passed. Only CURRENT_TASK.md, PROJECT_STATUS.md and DECISIONS.md changed in this review.

## Historical checkpoint

- Local December 23 run evidence supersedes the earlier pending-settlement checkpoint. The legacy settlement receipt records both releases. The subsequent timing pilot checked Atlas 006 and 007 readiness, recorded the reduced balance and saved a review-ready Water Cycle Test candidate. Atlas state was not queried during this offline review.
- Two free Nemotron pilots failed in the adapter at $0. Two Terra pilots failed local validation. The second ended Scene 2 beat 2 at frame 215 against a limit of 210. The revised prompt and spoken-word estimates preserve strict cue bounds. Offline replay rejected that original response and validated the later four-scene, 28-second candidate.
- The ignored audit batch `runs/f09-terra-legacy-entries.json` contains both LegacyPaidEntry records. Job and generation IDs, one-shot dispatch counts, attempt usage, quotes and charges were checked against the approved and development pilot captures, usage lookups and `runs/f09-terra-legacy-settlement-evidence.json`. Keep the batch for audit only.

## Spending and approvals

| Terra pilot | Quote | Provider charge | Recorded release | Amount held or charged |
| --- | ---: | ---: | ---: | ---: |
| Approved | $0.033677 | $0.010321 | $0.023356 | $0.010321 |
| Development | $0.033677 | $0.009626 | $0.024051 | $0.009626 |
| Timing | $0.033993 | $0.010333 | $0.023660 | $0.010333 |
| Final | $0.034809 | $0.009941 | $0.024868 | $0.009941 |

The first two releases totaled $0.047407. The timing pilot initially raised committed spend to $0.053940. Its release reduced that amount to $0.030280 before the final pilot. The four settled charges total $0.040221.

Paid mode is disabled locally. Prior permits were used. No new live calls, metadata checks, migrations, settlements or permits were authorized or performed in this review. Preserve the $1 key cap, independent UTC daily limits (configured development 5 per mode, otherwise 1), owner minute limit, exact quote, pinned route, no BYOK, single-use permit, sticky spend lock and no automatic retry or fallback.

## Offline preview and review

- `runs/f09-terra-preview/a-puddles-journey.mp4` is the silent Remotion review of the exact saved candidate. Native replay with the saved highlighted captions reproduced both hashes. Full decode passed for one H.264 stream, 1080 x 1920, 30 fps, 840 frames, 28 seconds. Timing uses synthetic word estimates. The 65-word narration is accurate for a simplified water cycle and runs at 137-146 words per minute across four seven-second scenes.
- All five cues resolved within bounds. Frame review confirmed the four traces. At 11.37 seconds the evaporation trace goes down. At 21.40 seconds rainfall travels up. The water asset depicts vapor as a liquid drop in scenes 2 and 3. At 23.03 seconds the collection activation has no visible effect because the water illustration ignores activation. Purpose lines in scenes 3 and 4 truncate. Hold visual approval.
- Production Storyboard verification used `node --conditions=react-server runs/f09-terra-ui.mjs` with the stored candidate in disposable MongoDB. The service and API preserved both hashes and the complete content under local project scope. All four scene previews, cue labels, narration, history, refresh, disabled generation, Apply availability, owner isolation and 320/390 px layouts passed. No Apply occurred. Standalone browser launches failed and the Remotion browser launcher passed. No Atlas query was made.

## Visual investigation

- The original Terra response and saved content reproduced both hashes and the exact synthetic timeline. The two-subject journey layout places the first item above the second. The renderer follows the declared connector endpoints. The model's ordering causes downward evaporation and upward rainfall. It also selected a liquid-drop illustration for vapor. These planning issues remain in the original candidate.
- Updated the shared prompt to explain subject order, direction, icon meaning, labeled process diagrams and short display text. The recalculated offline Terra estimate for the saved brief is $0.034809. The historical reservation and all spending restrictions still apply.
- Fixed general rendering defects. Activation now gives all semantic subjects a brief 8% pulse and subtle highlight, alongside existing asset-specific state changes. The top text can wrap in the reserved space above the headline. The two clipped purpose lines now fit. No validation changes or candidate edits.
- Compare `runs/f09-terra-comparison/comparison.html` with the original preview above. The revised renderer shows the collection response at frame 703. The API fixture stills at frames 287, 298 and 308 show the pulse and the existing database state change.
- Revised silent MP4 at `runs/f09-terra-comparison/a-puddles-journey.mp4` passed full decode and matched the original 28 seconds, 840 frames, 30 fps and 1080 x 1920 profile.

## Verification

`node --test tests/components.test.ts tests/semantic.test.ts tests/editorial.test.ts tests/motion.test.ts` passed 20/20. `node --conditions=react-server --test tests/db/storyboards-provider.test.ts tests/db/storyboards-paid.test.ts` passed 12/12. `npm.cmd run typecheck` and `git diff --check` passed. The earlier 122-test run, production build and browser verification predate these edits. Repeat full verification before milestone acceptance.

## Previous F09 action

Owner review of the comparison and remaining planning issues. Hold Apply and visual approval. The new guidance has only been verified offline. Any new live evaluation or settlement needs separate approval. No new API use, Atlas writes, dependencies, commits, pushes or F10 work. See D114 and the final F09 sections of PROJECT_STATUS.md.
