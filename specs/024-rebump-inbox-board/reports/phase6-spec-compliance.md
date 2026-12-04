## Spec compliance — Phase 6 (US2), WP-08, WP-08F, WP-09, WP-09F (c1af531, 53aa5d7, a4b7137, 5d20013)

Covered: FR-005 (J/K, arrows, Enter->focusPrimary, Escape->row, selection kept: InboxView.tsx onKey, neighbour()), FR-006 (A/D/1-3 only arm; AskCard.tsx PermissionBody arm/confirm, useCardKeys), FR-007 (rule shown, disabled with reason: AskCard.tsx PermissionBody), FR-008 for permission and question/plan-as-ask (useDelayedAction.ts 5 s window, fail-closed unmount, sent ref, row PendingStrip), FR-009 (focus-next, "Resuelto" line, empty state + board link, onOpenBoard wired App.tsx:431), FR-010 (sub line "title · text", relative time, .ib-x 32/44 px).
Tests exist for all of the above (useDelayedAction.test.ts, AskCard.test.tsx, InboxView.test.tsx; not re-run here).

Missing:
- [MEDIUM] FR-008 / US2 scenario 3: review comments get no armed/cancel window. T017 lists "review comments", but nothing in the diff touches the review-comments send path (PrView and the review UI are unchanged; AskCard only handles ask/permission/notice). Plan approval is covered only if it arrives as an `ask` through QuestionBody. Verify and either wire it or record the exception in decisions.md.
- [MEDIUM] US2 scenario 1: the armed state is not announced as text "Permitir una vez · pulsa ⌘↵ para confirmar". The armed choice is shown only as a primary-styled button with aria-pressed, plus a "Confirmar ⌘↵" button (AskCard.tsx PermissionBody). There is no i18n string or test for the spec's wording. Screen-reader and keyboard users get no armed announcement.

Deviates:
- [LOW] Scenario 3 wording: the window shows "Se envía «{label}» en {n} s" + "Cancelar" (AskCard.tsx PendingSend) and the row shows "Enviando en {n} s · Cancelar envío". The spec's "Enviando en 5 s · Cancelar" is nearly met. Behaviour is equivalent.
- [LOW] FR-009 / scenario 4: the "Resuelto" line is derived from any item that disappears (InboxView.tsx useLayoutEffect, prevTasks diff). That includes ignored, cleared, expired and dismissed items, not only resolved ones. It is appended after the group's rows (not in place of the row) and shown for 4 s. It is not shown when the last item goes (flat.length is 0), which is fine since the empty state takes over.
- [LOW] Scenario 4 "counters go down by one": not verified in this phase's code or tests. It depends on the daemon refresh.

Extra: none significant. WP-08F (cancel on unmount instead of flush) and the `sent` guard follow wp08-security.md findings; WP-09F pending strip addresses its MEDIUM. The Escape/Enter handling is outside the text-target guard, which is acceptable.

Untested/open from wp08-security.md still visible in code: [LOW] the document-level ⌘↵ ignores isTextTarget and e.repeat. The repeat double-send is closed by `sent`.

Counts: CRITICAL 0, HIGH 0, MEDIUM 2, LOW 3.

VERDICT: ⚠️ GAPS
