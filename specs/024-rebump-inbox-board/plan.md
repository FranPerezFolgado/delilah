# Implementation Plan: Rebump 2026-12 · Inbox and board

**Branch**: `024-rebump-inbox-board` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

## Summary

Make the Inbox the complete, keyboard-safe queue and the board fully visible, with one
counting rule. Technical approach: (1) the daemon stamps notice items with an optional
`expires_at` and filters expired ones in `collect()`; (2) one shared client function
(`needsYou`) replaces the five `BLOCKING.filter(...)` sites; (3) the Inbox UI gains a
5 s "armed" send window for permission/question/plan/review answers, an always-rule
preview, and focus-to-next after a resolve; (4) the board gets edge indicators, a
waiting-count control in the header, a single attention banner and un-nested card
controls; (5) Sidebar orders attention first and caps the task list with "Ver las N
tareas…"; the status bar folds secondary items at 860 px but keeps Logs and Settings.
The current app look wins: only structure from the mock, existing tokens and components.

## Technical Context

**Language/Version**: Rust (workspace, `delilah-daemon`), TypeScript 5 + React (Vite, `app/`)
**Primary Dependencies**: axum, sqlx (SQLite), serde; React, Vitest, Playwright (e2e)
**Storage**: SQLite. No new table: expiry is derived (`since` + per-kind life) at read time. `inbox_dismissals` and `pr_notices` unchanged. No migration (FR-024 satisfied by "only if needed").
**Testing**: `cargo test -p delilah-daemon`; fixtures `blocking_kinds.json` + new `needs_you_kinds.json`; `cd app && npx tsc --noEmit && npx vitest run`; e2e `app/e2e` (known failing permission-card case is not ours)
**Target Platform**: macOS desktop (Tauri) + the same UI in a browser preview
**Project Type**: desktop app (daemon + web UI)
**Performance Goals**: collect() stays O(items); no extra queries per request
**Constraints**: additive contract only; fields kept separate from spec E; no shipped migration edited; no version bump
**Scale/Scope**: ~8 files UI, 2 Rust files, ~12 test files

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template: no gates apply. Project rules
from CLAUDE.md are the gates: additive contract (OK), docs/status+usage+decisions updated
(planned, last task), no version bump (OK), preview not the installed daemon (OK).

## Project Structure

```text
specs/024-rebump-inbox-board/{spec,plan,research,data-model,quickstart,tasks}.md
specs/024-rebump-inbox-board/contracts/inbox-expires-at.md
crates/delilah-daemon/src/inbox.rs        # expires_at, gaps found by the audit, filter in collect()
crates/delilah-daemon/src/inbox_policy.rs (new)  # per-kind needs_you / blocking / life
crates/delilah-daemon/tests/              # inbox expiry tests (+ blocking_kinds fixture untouched)
app/src/api.ts                            # InboxItem.expires_at?, needsYou()
app/src/needsYou.ts (new)                 # the one counting rule + unit labels
app/src/App.tsx, alerts.ts, trayModel.ts, trayPanel.ts, vocab.ts   # use needsYou()
app/src/components/InboxView.tsx/.css     # list+detail keyboard, armed send, focus-next, ready-to-review, empty
app/src/components/AskCard.tsx            # armed answer + always-rule preview (inbox variant)
app/src/components/BoardView.tsx/.css     # edge indicators, waiting control, banner, un-nested card
app/src/components/Sidebar.tsx/.css       # attention first, "Ver las N tareas…"
app/src/components/StatusBar.tsx/.css     # 860 px folding, Logs+Settings kept
app/src/i18n/en/*.ts                      # new strings
docs/{status,usage,decisions}.md
```

## Design decisions (details in research.md)

0. **Audit first (FR-001/002)**: a first task lists every board "Te espera"/"Error" status against `collect()` and names the gaps (task failed, branch error, branch behind its base). Each gap gets an item built in `collect()` from existing signals. Merge-conflict detection stays out of reach (follow-up, recorded in decisions).
1. **One daemon-owned kind policy** in a new small module `crates/delilah-daemon/src/inbox_policy.rs`: per `ItemKind`: `needs_you` (counted, never expires), `blocking` (not clearable by hand; today's `is_blocking`, unchanged) and `life` (notices only). `is_blocking()` and `notice_kind()` keep their signatures and read the table. `needs_you` = the 8 blocking kinds + `failed`, `branch`, `base-stale`, `suggest-review`, `handoff` (they stop or await the person). Fixtures: `blocking_kinds.json` stays; new `needs_you_kinds.json` pins the counted set; `api.ts` exports `NEEDS_YOU` and `vocab.test.ts` checks both against the fixtures.
2. **Expiry is daemon-side and derived**: `expires_at = since + life(kind)` for kinds that are not `needs_you` and have a stable `since` (stored notices: `NoticeRow.created_at`; kinds with `since = now()` get none). Lives: usage-pause 24 h; merged/opened/turn-done 2 d; other notices 7 d. `collect()` drops expired notices from the live list, so counters stay consistent.
3. **History (FR-013)**: `GET /api/v1/inbox?include_expired=1` also returns notices expired in the last 7 days (flagged by `expires_at` in the past); the UI shows them in a collapsed "Caducados" group under the notices; they never count. Default `/inbox` is unchanged.
4. **No migration**: expiry is derived; dismissals/`pr_notices` unchanged.
5. **One counting rule, one owner**: `app/src/needsYou.ts` exports `needsYou(inbox)` (filters `NEEDS_YOU`), `waitingTasks(tasks)` and the unit labels; `api.ts` keeps only the types and the `BLOCKING`/`NEEDS_YOU` lists. Badge (`alerts.ts:70`), Sidebar, tray model/panel, status bar and Inbox pill use it; `alerts.ts:80` (pop-up decision) keeps `BLOCKING` on purpose (only answerable asks pop up) and a comment says so.
6. **Armed send (FR-006/008)**: A/D (and 1–3) only arm a choice; `⌘↵` or the primary button confirms; confirming starts a 5 s cancel window with a visible countdown, then the API call. Armed/pending state lives in `InboxView` (survives ↑/↓ selection changes; a pending send keeps its item), not in `AskCard`. A shared `useDelayedAction` hook is extracted for this; `ProposalCard` (a window that runs after the action) is not touched. No Undo after a sent answer.
7. **Always rule (FR-007)**: `allow_always` shows `permission.rule` under the button; disabled with a reason when no bounded rule.
8. **Focus-next (FR-009)**: when the selected id disappears, selection moves to the next flat item, else the previous (minimal change to the selection logic; no new live-region).
9. **"Listo para revisar" (FR-010)**: rendered from the existing `suggest-review`/`review` items with links to Changes/PR; no new kind.
10. **Board**: `.col` min-width 220 → 164 with a left-edge indicator mirroring `.board-more`; a header control "N esperan" that filters to waiting tasks; the card root becomes an `article` with a title `<button>` and the reply `<button>` as siblings (no nested interactive); one attention banner.
11. **Sidebar/StatusBar**: Sidebar only reorders attention first and adds the "Ver las N tareas…" row (nothing more); StatusBar collapses tone counters into one pill at ≤ 860 px while Logs and Settings stay (adds a Settings button there if absent).

## Contract change

Additive optional `expires_at` on `InboxItem` (Rust `Option<DateTime<Utc>>`, `skip_serializing_if`; TS `expires_at?: string`). See [contracts/inbox-expires-at.md](contracts/inbox-expires-at.md). Spec E's PR-review fields are separate and not touched.

## Risks

- Dismissed-then-expired ids: dismissals are keyed by id; an expired item simply never appears, so no interaction.
- Clock skew between daemon and UI: the client never decides expiry, only displays it.
- `⌘↵` collisions with existing send keys in `AskCard` textareas: armed state is per card and ignored while a text field has focus (existing `isTextTarget` rule).
