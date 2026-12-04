# Progress — 024-rebump-inbox-board

Branch: 024-rebump-inbox-board · Base: b7935e3 · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 2 | 2A | verified | 1 | 8bc3407 | |
| WP-02 | 2 | 2B | verified | 1 | c765965 | |
| WP-03 | 3 | 3A | verified | 1 | f3bb480 | |
| WP-04 | 3 | 3A | verified | 1 | c727710 | |
| WP-05 | 4 | 4A | verified | 1 | a60ec33 | contract: needs care, see findings |
| WP-06 | 4 | 4B | verified | 1 | 01a8ef6 | |
| WP-07 | 5 | 5A | verified | 1 | c53ddc6 | |
| WP-08 | 6 | 6A | verified | 1 | c1af531 | |
| WP-09 | 6 | 6B | verified | 1 | a4b7137 | WP-09F pending strip + board link |
| WP-10 | 7 | 7A | verified | 1 | | 40820a2 | onOpenInbox wired in WP-11 |
| WP-11 | 8 | 8A | verified | 1 | ecd606a | |
| WP-12 | 8 | 8A | verified | 1 | 25d9fef | |
| WP-13 | 9 | 9A | verified | 1 | e3a2634 + 8a83198 (13F daemon) | UI fixes; WP-13T c59e4e2 tests |
| WP-14 | 9 | 9A | verified | 1 | ef84365 | docs |
| WP-15 | 9 | 9B | verified | 1 | | cargo test --workspace and app tsc+vitest pass; crops approximate |

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 2 | architecture | MEDIUM | `ALL` kinds list in inbox_policy.rs is hand-maintained (test hardcodes 20); a new ItemKind could skip the fixture tests | inbox_policy.rs |
| 2 | architecture | MEDIUM | Stale doc comment on `is_blocking` (inbox.rs ~:203); phase 3 `needsYou.ts` must import `NEEDS_YOU`, not redeclare | inbox.rs |
| 2 | architecture | LOW | `blocking`/`needs_you` are methods, `life` a free fn: pick one style; plan decision 1 says notice_kind() reads the table but it is unchanged | inbox_policy.rs |
| 2 | contract | LOW | TS `InboxKind` lacks ParentTaskLive/ParentTaskReady (pre-existing); unknown-kind-as-notice client test still needed | api.ts |
| 3 | spec-compliance | MEDIUM | "Listo para revisar" summary is the daemon notice text, not the agent's own summary; item carries no checks data (green icon dropped). Follow-up: carry CI state and the agent summary on the item | InboxView.tsx |
| 3 | spec-compliance | MEDIUM | suggest-review and review share the "Listo para revisar" label | InboxView.tsx |
| 5 | implementer | MEDIUM | `tray/TrayWindow.tsx:103,:155` still say "Te esperan" while its count is now the needsYou count; GlobalNotices.tsx:67 says "N tareas te esperan" with its own task count. Align label/unit (FR-016) | app/src/tray/TrayWindow.tsx |
| 4-5 | spec-compliance | MEDIUM | SC-001 has no automated test (tasks vs Inbox items over all blocking states): covered by WP-13 | needsYou.test.ts |
| 5 | architecture | MEDIUM | `waitingTasks` exported but unused: StatusBar counts waiting tasks in its own loop | StatusBar.tsx |
| 5 | architecture | MEDIUM | Tray icon "attention" state now uses NEEDS_YOU instead of BLOCKING (behaviour change); stale `TrayState` comment | trayModel.ts |
| 5 | architecture | MEDIUM | Expiry check duplicated in `needing()` and `Expired()`; each calls Date.now(): pill and Caducados can disagree at the boundary. Export `isExpired(item, now)` | needsYou.ts, InboxView.tsx |
| 5 | architecture | LOW | GlobalNotices.tsx:67 third phrasing of the waiting-task unit; shared unit strings live in i18n/en/InboxView.ts; `clearable` follows BLOCKING while counting follows NEEDS_YOU (comment only) | various |
| 6 | security | LOW | ⌘↵ is a document-level listener that works from any focused field; a failed send only toasts (inbox sender has no `error`); armed state lives in the card, not InboxView (decision 6): fails safe. canReply textarea sends free text directly: document the exception in decisions.md | AskCard.tsx |
| 6 | security (re-check) | LOW | After the window fires and the request is in flight, a second ⌘↵ can open a new window and re-send; daemon returns 404 so only an error toast results | useDelayedAction.ts / AskCard.tsx |
| 6 | spec-compliance | MEDIUM | FR-008 review comments (T017) get no armed/cancel window: PrView/review send path untouched. Wire it up or record the exception in decisions.md | PrView / review UI |
| 6 | spec-compliance | MEDIUM | Armed permission is not announced as "Permitir una vez · pulsa ⌘↵ para confirmar" (scenario 1); only a highlighted button + "Confirmar ⌘↵"; no string or test | AskCard.tsx |
| 6 | spec-compliance | LOW | "Resuelto" line shows for any vanished item (ignored, cleared, expired) and sits after the group rows, not in place of the row; countdown wording differs from spec; "counters go down by one" (scenario 4) untested here | InboxView.tsx |
| 7-8 | spec-compliance | MEDIUM | FR-019/US5.4: StatusBadge still in the card's top row (.kcard-top); spec says phase and status on the bottom row. No test for the 2-line clamp or status position | BoardView.tsx |
| 7-8 | spec-compliance | LOW | Edge "N esperan" counts come from filtered cards (change with the waiting toggle/filters); banner and chip use the unfiltered count. Right edge indicator and click-anywhere card untested | BoardView.tsx |
| 7-8 | spec-compliance | LOW | Extras no task asked for: "N esperan" chip toggles a waiting-only filter; status bar "Ajustes" button (spec-implied by FR-022). Document both in docs/usage.md | BoardView.tsx, StatusBar.tsx |
| 4-8 | ui-verifier | MEDIUM | "Limpiar avisos" also removed base-stale/setup-error items (NEEDS_YOU but not BLOCKING): clearable follows BLOCKING, counting follows NEEDS_YOU. Decide whether needs-you kinds may be cleared; if not, exclude them | vocab.ts kindOf / InboxView.tsx |
| 4-8 | ui-verifier | LOW | "Ver las 1 tareas…" grammar at N=1 (use tn); bulk Deshacer of Limpiar avisos, 860 px exact, armed A/D + rule, empty state, hover full title: not verified in the browser | Sidebar.tsx |
| 9 | ui-verifier | RESOLVED | Fixed in WP-13/13F and confirmed in the browser: status badge in the bottom row, "Ver la tarea…", Limpiar avisos leaves needs-you items, bulk Deshacer, 860 px (iframe-emulated) with Logs and Ajustes | BoardView, Sidebar, inbox.rs |
| 9 | ui-verifier | LOW | Not exercised in a browser (seed has no permission item, 1 hidden task, an unanswerable question): armed A/D announcement and "Permitir siempre", "Todo al día" empty state, "Ver las N tareas…" plural, native hover tooltip. Covered by unit tests only | AskCard, InboxView, Sidebar |
| 9 | ui-verifier | LOW | Notice rows read "caduca en 1 dhace 2 min": no separator between expiry and age (may be only textContent of two spans; check the CSS gap) | InboxView.tsx |
| 9 | ui-verifier | LOW | Crops in reports/crops/ are approximations (1024 px viewport for the inbox, scaled iframes for the board); docs/redesign/objetivo/ does not exist in the worktree, so T024 target crops are not produced | reports/crops |
