feat: inbox holds every item that needs you, with armed answers

## What and why

The Inbox is now the whole queue: every state that blocks a person on a task (failed, branch problem, base behind, review ready, question, permission) is an item with the same primary action the task screen offers. "Zero items" means nothing needs you. Answers that reach the agent are armed first with a 5 s cancel window, so an accidental A/D or ⌘↵ can be taken back, and informational notices expire by themselves instead of piling up.

## Changes

- Daemon: `NEEDS_YOU` kind policy and audit; pending items for failed, branch, base-stale, suggest-review and handoff; `expires_at` derived from each kind's life (no migration).
- Counting: one rule for "needs you" (items) and "waiting" (tasks) across the Inbox pill, sidebar badge, Dock/menu-bar badge, popover and status bar.
- Inbox: keyboard triage (J/K, A/D, ⌘↵), armed 5 s window with Cancelar, notices show expiry and can be ignored, "Limpiar avisos" with bulk Deshacer; needs-you items are never cleared.
- Board: columns fill the width at 1280 px, edge indicator for hidden columns, status badge on the bottom row of each card, "N esperan" chip and banner.
- Sidebar: attention-first task list and "Ver las N tareas…" row.
- Status bar: folds at 860 px and keeps Logs and Ajustes reachable.
- Tests: daemon simulated-clock test (expired notice gone after a refresh, blocking item at +30 days kept), counting matrix over pill, badges, popover and status bar, keyboard walk through the Inbox, Playwright spec for Inbox and Board at 1280 and 860 px.

## How to test

- `cargo test --workspace`
- `cd app && npx tsc --noEmit && npx vitest run`
- `cd app && npx playwright test e2e/inbox-board.spec.ts` (written, listed, not yet run; see Notes)
- Preview: `scripts/preview.sh`, open the printed UI URL and check:
  - Inbox: a failed task and a question each appear as one item; A then ⌘↵ shows "Enviando en 5 s · Cancelar"; Cancelar leaves the item in place.
  - Notices: "Limpiar avisos" removes only notices and offers Deshacer.
  - Board at 1280 and at 860 px: all columns or edge indicator, Logs and Ajustes visible.

## Compatibility

- `GET /api/v1/inbox` gains an optional `include_expired=1` and an additive `expires_at` field on items; old clients ignore both.
- `POST /inbox/clear` skips needs-you kinds, and a single dismiss of a needs-you item now answers 409 (behaviour change for old clients).
- Tray attention state now follows the needs-you count (was the blocking count).
- No migration, no stored-data change, no version bump (the release is decided separately).

## Docs updated

- `docs/status.md`, `docs/usage.md`, `docs/architecture.md`: the Inbox, Board and counting behaviour.
- `docs/decisions.md` 121 to 125: one counting rule, derived expiry, armed send with a 5 s window, no merge-conflict detector (follow-up), which items "Limpiar avisos" may clear.

## Checklist

- [x] Tests added or updated
- [x] Checks pass locally (`cargo test --workspace`, `tsc --noEmit`, `vitest run`)
- [x] Title is a Conventional Commit
- [x] Docs updated

## Notes

Not verified in a browser (unit tests only): the armed A/D announcement and "Permitir siempre" with its disabled state, the "Todo al día" empty state, and the plural "Ver las N tareas…" row (the seed has one hidden task). The hover tooltip on a card's full title was not seen.

The Playwright spec `app/e2e/inbox-board.spec.ts` was not executed. It needs the daemon and the Vite harness, and its selectors (`.ib-pill`, `footer.statusbar`, the 860 px "Settings" button) may need adjusting on the first run. It does not touch the known permission-card failure.

Screenshots in `specs/024-rebump-inbox-board/reports/crops/` are approximations: the Inbox crop was taken at a 1024 px viewport, the board crops are scaled iframes. The target crops under `docs/redesign/objetivo/` were not produced because that folder is untracked in the main checkout; the crops are not part of this PR.

Open findings carried into follow-ups (from `specs/024-rebump-inbox-board/progress.md`):
- "Listo para revisar" shows the daemon notice text rather than the agent's summary, and the item carries no CI state (the green check is dropped); suggest-review and review share the label.
- Review comments (spec E) are not armed; recorded as an exception in decision 123.
- `tray/TrayWindow.tsx` and `GlobalNotices.tsx` still use "te esperan" wording while the count is now items; align the unit (FR-016).
- Expiry check is duplicated in `needing()` and `Expired()`; export `isExpired(item, now)` so the pill and "Caducados" cannot disagree at the boundary.
- `waitingTasks` is exported but unused; StatusBar counts waiting tasks in its own loop.
- Notice rows read "caduca en 1 dhace 2 min" with no separator (check the CSS gap).
- Card status position and the 2-line title clamp have no test.
- Client `InboxKind` still lacks ParentTaskLive and ParentTaskReady (pre-existing).
- The `ALL` kinds list in `inbox_policy.rs` is hand-maintained; a new kind could skip the fixture tests.
- A second ⌘↵ after the window fired can re-send; the daemon answers 404, so only an error toast shows.
