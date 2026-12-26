# Codex Performance Improvement Plan

**Project:** VideoCraft AI — an application that creates short videos using AI-generated storyboards, voice narration and animated graphics.

**Goal:** Complete more development work within the same Codex allowance, without compromising quality or security.

## 1. Current performance

Baseline: 25 December 2026 (previous seven days of local Codex logs).

| Metric | Current | Initial target |
|---|---:|---|
| Average context (information per request) | 213.4K tokens | Below 150K |
| Maximum context (largest request) | 449.78K tokens | Below 250K |
| Uncached input tokens | 6.35M | Lower for equivalent work |
| Tool calls (file reads, commands, etc.) | 1,885 | Fewer per milestone |
| Output tokens | 854.08K | Monitor |
| Recorded requests | 2,031 | Monitor |
| Usage for equivalent work | 100% (reference) | 70% (target) |

K = thousand; M = million. The 30% usage reduction is an experimental target, not a measured saving. Local token counts are not direct quota measurements.

## 2. Five major improvements

### 1. Separate chat windows
**Before:** One Codex chat handled the foundation, video engine and authentication features, accumulating a large conversation history.

**After:** Use a separate chat for each major milestone. For example, finish authentication in one chat and build the dashboard in another. Keep related debugging in the same chat.

**Benefit:** Less unrelated conversation history to process.

### 2. Optimise AGENTS.md
`AGENTS.md` is the instruction file that tells Codex how to work on the project.

**Before:** It contains old prototype instructions, repeated rules and conflicting branch guidance.

**After:** Keep one concise, up-to-date set of instructions. For example, remove the outdated instruction to defer Next.js now that the application uses it. Preserve security, testing and spending safeguards.

**Benefit:** Less repeated instruction overhead and confusion.

### 3. Read only relevant context
Context is the information Codex receives to understand and complete a task.

**Before:** Codex is instructed to read several full project documents before editing.

**After:** Read only what the task requires. For example, when fixing the login page, inspect authentication requirements and relevant code rather than the entire video-rendering design. Read additional material when dependencies require it.

**Benefit:** Smaller requests and less unnecessary investigation.

### 4. Maintain CURRENT_TASK.md
This is a short handover file that records where development stopped.

**Before:** Continuing work may require reconstructing progress from a long conversation or investigating the repository again.

**After:** Record the current milestone, branch, completed work, remaining work, test results, blockers, approvals and next action. For example, if storyboard generation is interrupted, the next chat reads the checkpoint and verifies the relevant code before continuing.

**Benefit:** Faster continuation with less repeated investigation.

### 5. Reduce unnecessary tool calls
Tool calls are actions Codex performs, such as reading files, running tests and checking terminal processes.

**Before:** Logs show repeated file reads and frequent process checks.

**After:** Reuse unchanged information, group independent commands and wait appropriately for long-running processes. For example, while rendering a video, avoid checking the process every second when a longer wait is suitable. Run focused tests during development and full relevant verification before completing the milestone.

**Benefit:** Less execution overhead without skipping necessary work.

## 3. Measure progress

The local analytics script is scheduled for Sundays at 9 PM. The historical dashboard preserves the baseline and shows weekly trends. First scheduled execution is still pending verification.

Compare equivalent completed work, actual Codex allowance consumption and quality alongside the dashboard metrics. Lower activity alone does not prove better efficiency.

**Implementation order:** Update AGENTS.md (points 2, 3 and 5), create CURRENT_TASK.md (point 4), then adopt the new chat workflow (point 1).
