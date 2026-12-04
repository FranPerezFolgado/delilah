# Feature Specification: Rebump review: line comments, checks, merge when green (Spec E)

**Feature Branch**: `025-rebump-review`
**Created**: 2026-12-03
**Status**: Draft
**Input**: Spec E of `docs/redesign/specs-plan.md` ("Revisión: comentarios por línea, pestaña de checks, merge en verde"; contract `api.rs` ↔ `api.ts`, zone daemon + `PrView`). The mock `docs/redesign/rebump-2026-12.html` (`changesBody`, `prBody`) is a structure mock, not a pixel guide: where it differs from the current app on something this spec does not change, **the current app wins**. Wording "Fusionar" was fixed by spec 019 and stays.

## Source excerpts (the plan files are untracked in the main checkout)

From `specs-plan.md`:
- Row E: "Comentarios por línea, pestaña de checks, merge en verde (contrato `api.rs` ↔ `api.ts`) · daemon + `PrView` · depende de 0".
- "Fidelidad al aspecto actual": the mock is structure and flow, not pixels. Every spec carries before / target / result screenshots; the "before" for E is `docs/redesign/despues/Tarea-pr-claro.png` and `Tarea-pr-oscuro.png`.
- Out of this spec: task header and tabs (B), inbox and board (D, which also changes the API contract with `expires_at`; E keeps its fields separate), parent/subtask PR features such as "Actualizar rama" and the parent PR (I).

From the mock:
- Diff: a "+" button on each line ("Comentar línea N"), a comment card under the line with "Quitar", a bar "N comentarios sin enviar / Sin comentarios" with the button "Enviar al agente" (disabled with zero comments; toast "Comentarios enviados al agente").
- PR: a header card (number, title, base, state pill "Checks en verde" / "2 checks fallan"), a "Checks · N" card (status dot, name, detail, "Reintentar" on failed ones, "Auto-fix de CI" switch), and actions "Fusionar (squash)" (disabled with the reason "Bloqueado: hay checks fallando") plus "Fusionar cuando esté en verde".

## What exists today (so the spec says what is new)

- The PR tab already lists every CI check read-only with its state and link, shows a "Hay checks fallando" / "aún no han terminado" reason when merge is blocked, lists review comments read-only, offers "Fusionar" behind a confirmation, "Listo para revisar" (mark ready) and "Ask the agent to fix it".
- Autopilot and the PR loop **never merge** (docs/usage.md, decisions 29 and 31). Merging is always a click.
- The Changes tab shows the task's local diff, read-only.

New in this spec: comments on diff lines sent as one batch; a retry for a failed check; and an explicit, per-PR "merge when green" that this spec makes the first sanctioned case of Delilah merging without the user present at the moment of merging.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Comment on diff lines and send them in one batch (Priority: P1)

While reviewing the agent's work in the Changes tab, a person points at a line, writes a short comment, repeats on other lines, and sends all of them to the task's agent in a single message, instead of typing "in file X line 42, change …" by hand.

**Why this priority**: It is the main review loop and the one thing the competitors have that Delilah lacks (`competitor-notes.md`). It needs no GitHub at all.

**Independent Test**: Open a task with changes, comment on three lines (one added, one removed, one in another file), send; check that the agent's session receives one message naming file, line and text of each, and that the draft bar is empty afterwards.

**Acceptance Scenarios**:
1. **Given** a diff in the Changes tab, **When** the person hovers or focuses a line, **Then** a "+" control appears with the accessible name "Comentar línea N", reachable with the keyboard.
2. **Given** an open comment box, **When** the person writes text and confirms, **Then** the comment shows as a card under that line and the bar reads "N comentarios sin enviar".
3. **Given** a draft comment, **When** the person chooses "Quitar", **Then** it disappears and the count drops; with zero comments the bar reads "Sin comentarios" and "Enviar al agente" is disabled.
4. **Given** one or more drafts, **When** the person chooses "Enviar al agente", **Then** one message with every comment (file, line, side added/removed, text) is delivered to the task's agent session and the drafts clear.
5. **Given** drafts and a switch of tab, task or a page reload, **When** the person returns, **Then** the drafts are still there (nothing is lost until sent or removed).
6. **Given** the task's agent is not running or its session is closed, **When** the person sends, **Then** they see why it cannot be delivered and the drafts are kept.

---

### User Story 2 - See checks clearly and retry a failed one (Priority: P2)

On the PR tab a person sees one "Checks · N" block: each check with a status mark (passed, failed, running, skipped), its name and a short detail, and a "Reintentar" button on failed ones. The CI auto-fix switch sits next to the block. The tab summarises with "Checks en verde" or "N checks fallan".

**Why this priority**: Checks are already listed, so this is a refinement plus one new action; it unblocks "merge when green".

**Independent Test**: With a fake `gh` returning one failed and several passing checks, open the PR tab: the summary, counts and the retry button appear; retrying re-runs the check and the row goes to "running".

**Acceptance Scenarios**:
1. **Given** a PR with N checks, **When** the PR tab opens, **Then** the block title shows N and the summary states "Checks en verde" when all passed, otherwise how many fail or still run.
2. **Given** a failed check that CI can re-run, **When** the person chooses "Reintentar", **Then** the check is re-requested, the row shows running within one refresh, and no other check changes.
3. **Given** a failed check that cannot be re-run from Delilah (for example an external status), **When** shown, **Then** it has its link but no "Reintentar".
4. **Given** more checks than the current limit, **When** the list is long, **Then** the block says how many are not shown instead of silently dropping them.
5. **Given** CI auto-fix is on for the task, **When** the block is shown, **Then** the switch reflects it and toggling it behaves as today (no change to autofix logic).

---

### User Story 3 - Merge when green (Priority: P2)

On a PR that is open and not draft, the person can choose "Fusionar cuando esté en verde". From then on the PR shows "Se fusionará cuando todo esté en verde", and Delilah merges it (with the chosen method, squash by default) as soon as every check has passed and nothing blocks it. The person can cancel it at any time before. "Fusionar" (merge now) stays, disabled with its reason while checks fail or run.

**Why this priority**: Saves waiting on CI, but it changes a standing rule ("never merges"), so it must be explicit, visible and cancellable.

**Independent Test**: Arm it on a PR with a running check; make the check pass; the PR merges without a click and the task archives as today; arm it and cancel; nothing merges.

**Acceptance Scenarios**:
1. **Given** a PR with failing or running checks, **When** the tab is shown, **Then** "Fusionar" is disabled with the reason and "Fusionar cuando esté en verde" is available.
2. **Given** the person arms it and confirms, **When** the last check passes, **Then** the PR is merged with the armed method and the PR tab shows merged; the task is archived by the existing rule (all counted PRs merged).
3. **Given** an armed PR, **When** the person opens the tab, **Then** it shows the armed state, the method, and "Cancelar" that disarms it at once.
4. **Given** an armed PR, **When** a check fails, **Then** nothing merges, the armed state stays visible with "esperando checks", and an inbox item for the failed CI is raised as today.
5. **Given** an armed PR, **When** the PR is closed, merged by hand, turned back to draft, or a review requests changes, **Then** the arm is dropped and the tab says why.
6. **Given** the checks are green when the person chooses it, **When** they confirm, **Then** it simply merges now (same as "Fusionar").
7. **Given** autopilot is on, **When** a PR opens, **Then** autopilot never arms merge-when-green; only a person does, per PR.
8. **Given** a branch protection or merge conflict makes the merge fail at the moment it fires, **When** it fails, **Then** the arm is dropped, the reason is shown, and the person is notified like any other PR problem.

---

### Edge Cases

- A comment on a line that no longer exists after the agent changes the file: the card stays, marked "la línea cambió", and is sent with the text and the line it was written on.
- Hundreds of draft comments: the bar still shows the count; sending is one message; a size limit tells the person to send in two batches.
- A PR with several PRs per task (spec 015): each PR has its own checks block and its own arm; arming one never arms another.
- `gh` signed out or missing: retry and arm are disabled with the same message the tab already shows.
- Two windows open on the same task: arming or cancelling in one shows in the other without reload.
- The daemon restarts while armed: the arm survives and is evaluated on the next check refresh.
- Light and dark themes, and the 860 px minimum window, keep the comment bar, the checks block and the actions readable without horizontal scroll.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each diff line in the Changes tab MUST offer a keyboard-reachable control to add a comment; comments MUST be possible on added, removed and context lines.
- **FR-002**: Draft comments MUST be listed under their line, individually removable, and counted in a bar that reads "N comentarios sin enviar" or "Sin comentarios".
- **FR-003**: Drafts MUST survive tab switches and reloads and MUST be per task.
- **FR-004**: "Enviar al agente" MUST deliver all drafts as one message to the task's agent, stating for each comment the file, line, side and text, then clear them; if delivery is impossible, drafts MUST be kept and the reason shown.
- **FR-005**: Line comments MUST NOT be posted to GitHub in this spec. *Resolved (default, coordinator autopilot): agent-only, as the mock's "Enviar al agente" shows; publishing to GitHub is later work.*
- **FR-006**: The PR tab MUST show a "Checks · N" block with, per check, status mark (not colour alone), name, detail and link, and a summary line ("Checks en verde" / "N checks fallan" / "N en curso").
- **FR-007**: A failed check that CI can re-run MUST show "Reintentar", which re-requests only that check; the result MUST be visible by the next refresh.
- **FR-008**: When the PR has more checks than the list holds, the block MUST state how many are not shown.
- **FR-009**: "Fusionar" MUST stay disabled, with a visible reason, while any check fails or runs, and keep the confirmation and the "Fusionar" wording of spec 019.
- **FR-010**: The PR tab MUST offer "Fusionar cuando esté en verde" on open, non-draft PRs; arming MUST be explicit (confirmation naming PR, method and that Delilah will merge unattended), per PR, and persisted.
- **FR-011**: While armed, Delilah MUST merge the PR as soon as all checks pass and nothing blocks it, re-checking the state right before merging; the merge result MUST feed the existing archive-when-merged rule.
- **FR-012**: An armed PR MUST be cancellable at any time, and the arm MUST be dropped on close, manual merge, return to draft, requested changes, or a failed merge, a change of the signed-in gh account, a new commit on the PR (head-changed) or a merge method the repository no longer allows (method-not-allowed), each with a visible reason.
- **FR-013**: Autopilot, the PR loop and CI auto-fix MUST NOT arm or trigger a merge; docs and decision records MUST be updated to say the only unattended merge is the one a person armed.
- **FR-014**: The API MUST carry the new data (draft/sent comments, per-check re-run, armed state with method and reason dropped) as additive fields and routes between `api.rs` and `api.ts`, with no change to existing fields and none shared with spec D's `expires_at`.
- **FR-015**: Armed state and drafts MUST update live in every open window.
- **FR-016**: All new strings MUST exist in Spanish and English; the spec 019 glossary MUST be respected.
- **FR-017**: The spec MUST be accompanied by before / target / result screenshots in light and dark (before: `docs/redesign/despues/Tarea-pr-*`; target: mock crops saved in `docs/redesign/objetivo/E-*.png`; result: Playwright captures), with any difference noted with its reason.
- **FR-018**: The current visual look of the PR tab and the diff MUST be kept; only the structure above changes.
- **FR-019**: When merge-when-green is armed and Delilah is not running, the PR MUST merge only while Delilah runs, and the arm confirmation MUST say so. *Resolved (default): Delilah's own watcher, no GitHub native auto-merge, because it needs a repo setting and bypasses Delilah's re-check and archive flow; the `gh pr merge --auto` path is later work.*

### Key Entities

- **Draft line comment**: task, file, line, side (added/removed/context), text, created time; lives until sent or removed.
- **Check**: name, state (passed, failed, running, skipped), detail, link, whether it can be re-run.
- **Armed merge**: PR, method, who armed it and when, state (waiting, merging, dropped with reason).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person can leave five comments on five lines and send them to the agent in under 60 seconds, with one message received by the agent.
- **SC-002**: No draft comment is lost across tab switches, task switches and reload (0 losses in the e2e scenario).
- **SC-003**: A failed check is retried in two clicks or fewer from the PR tab, and its row shows the new state within one refresh interval.
- **SC-004**: An armed PR merges within one refresh interval after its last check passes, with no click, and never when any check is failing, running, or the PR is draft.
- **SC-005**: No flow other than a person arming it ever merges a PR (verified by tests on autopilot, PR loop and auto-fix).
- **SC-006**: The PR tab and the commenting UI pass the contrast and keyboard checks of spec 019 in both themes and at 860 px.
- **SC-007**: Existing behaviour (merge now, mark ready, ask the agent to fix, CI auto-fix) keeps passing its current tests unchanged.

## Assumptions

- Line comments go to the task's agent only (FR-005); posting to GitHub and importing/resolving GitHub review threads are later work.
- Comments live on the Changes tab's local diff of the task, not on a GitHub PR diff, so they work before a PR exists.
- Checks stay a section of the PR tab: the tab bar belongs to spec B, so no new tab is added here.
- "Reintentar" covers checks CI can re-run (GitHub Actions runs); other statuses only link out.
- The merge method of an armed PR is the one chosen in the confirmation, squash by default, since the repo allows only squash.
- The armed PR stays armed through a failing check, and merges only when everything is green again. It does NOT survive a new push: the green was for another head, so the arm is dropped (`head-changed`) and the merge is pinned to the head that was armed, by design.
- Decision numbering: the new decision takes the next free number at the end (126 after the 024 branch; other specs run in parallel and may collide).
- Depends on spec 019 (in the parent branch); the generic dialogs from spec C (focus trap) are used for the confirmation.
- The known e2e failure in `app/e2e/screens.spec.ts` (permission card) is not part of this work.
