# WP-08 security review (c1af531)

Verdict: no CRITICAL. FR-006/007 and SC-002 hold. Two HIGH/MEDIUM gaps in FR-008 (cancel window) behaviour.

## Findings

[HIGH] app/src/useDelayedAction.ts:98-103 (unmount cleanup), used by InboxView.tsx:126
Problem: Unmounting the owner (leaving the Bandeja tab/view, closing the app view) calls fire() for every pending entry, so a permission armed and confirmed (incl. allow_always, or allow_once) is sent immediately and silently, skipping the remaining cancel window. A user who sees "Se envía en 4 s" and navigates away to think/cancel elsewhere cannot cancel; the allow is delivered. Confirmation was explicit (arm + confirm), but the stated safety property (5 s to cancel) is void exactly when the user moves away.
Fix: On unmount, cancel (drop) pending permission answers (fail closed; agent keeps waiting / terminal fallback) or keep the owner mounted above the router (app-level provider) so the timer completes with a visible countdown. If flush-on-leave is kept, never flush allow_always; and tell the user via toast.

[MEDIUM] app/src/components/InboxView.tsx:265-270
Problem: Pending state is shown only inside the card of that item. After selecting another item, the pending send of item A runs with no countdown, no cancel control, and no indicator in the list; it fires after 5 s unseen. The user can only cancel by re-selecting A within the window.
Fix: Show a pending badge/countdown on the list row (pending map is already keyed by item id) or a global "N envíos pendientes - Cancelar" strip.

[MEDIUM] app/src/components/AskCard.tsx:299-309 (PermissionBody), armed state
Problem: After the window fires, `armed` is kept and the card stays mounted until the refresh removes the item. Another ⌘↵ (or key repeat held) starts a new window and re-sends the same decision (double-send on the same request). The key guard in `start` only dedupes while an entry exists. Plan decision 6 says armed state lives in InboxView; it is in the card (fail-safe: selection change drops arming, but contradicts the plan).
Fix: Clear `armed` when the window starts/fires (or track a `sent` flag per item id until onChanged), and ignore e.repeat in useCardKeys. Same for QuestionBody sendAll.

[LOW] AskCard.tsx useCardKeys: ⌘↵ confirm is a document-level listener and ignores isTextTarget, so it fires from any focused field (search box, other textarea) while a card with keys is mounted. Requires prior explicit arm, so acceptable; QuestionBody also has a div onKeyDown, so both handlers run (deduped by start).

[LOW] Failed send: fire() deletes the entry first, error goes to a toast only (the inbox sender has no `error`, so the card's Err shows nothing). Armed choice stays, so retry is possible, but the failure is easy to miss and a 404/409 (request already resolved in terminal) is not distinguished.
Fix: Surface the error inside the card (sender.error from InboxView state per item) and clear the armed state on 404/409.

## Answers to the questions
- Send without explicit confirm: no. Keys 1-3, A, D only call arm(); a click on a choice only arms; send happens only via confirm() (button or ⌘↵) and always through start(). Question flow: Enter in the own-text field of an instant question and option clicks go through send() -> start() (cancel window), never direct. "allow_always" is not reachable by letter.
- Key repeat of A/D: only re-arms. Repeat of ⌘↵: deduped while a window is open, but not after it fires (see MEDIUM).
- Selection change: Item is keyed by idOf; run closures capture session id, ask id, decision/answers at confirm time and the entry key is that item id, so a pending send cannot be applied to a different item or decision. Stale id: if the request was resolved elsewhere the daemon call fails and a toast shows; no cross-item effect.
- Unmount while pending: sends (see HIGH). Judged a real risk for allow, even if documented.
- allow_always without displayed rule: no. Option exists only when p.ask.rule is truthy, the rule is rendered next to it, and a disabled button with a reason is shown otherwise; number-key mapping follows the same `decisions` list. Minor: the pending label does not repeat the rule.
- canReply textarea (InboxView.tsx:522-545): sends free text directly with Enter, no arming and no window. It is typed text the user composes, not a permission/question/plan/review answer, so it is outside FR-008's list and consistent with chat; just note it can be the answer to a "question"/"waiting" item without ask. Low, acceptable; document the exception in decisions.md.
