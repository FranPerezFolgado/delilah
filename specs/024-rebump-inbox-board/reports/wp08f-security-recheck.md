# WP-08F security re-check (53aa5d7, 5d20013)

Verdict: PASS. Earlier HIGH (send on unmount) is fixed. No new HIGH/MEDIUM.

Confirmed
- Unmount: `useDelayedActions` cleanup (useDelayedAction.ts:89-96) clears every timer and the map; nothing fires. Fail closed. Selecting another item does not unmount the owner (InboxView), so pending windows survive selection and still fire once, as intended.
- Single send: `start` ignores a key that already has an entry; `fire`/`cancel` delete the entry and clear the timer first, so a timer fires at most once and a cancelled one never runs.
- Cancel from row (InboxView.tsx:413-439): the strip cancels by the row's own id (`delayed.cancel(idOf(i))`), not by selection. Click and Enter/Space call stopPropagation, so the row onClick (select/open) and the document Enter handler (which treats role=option descendants as a row) do not run. Cancel cannot select or confirm another item.
- Keys (AskCard.tsx:69-84, 290-307): 1-3, A, D only call `arm` (state). Only Cmd/Ctrl+Enter or the Confirmar button reach `sender.start`. For questions 1-3 only `choose`. Arming is blocked while pending.
- Sender wiring (InboxView.tsx:342-346): the key comes from the mounted `current`, and Item is keyed by id, so a run closure always uses its own ask id.

Residual, LOW
[LOW] app/src/components/AskCard.tsx:293-301 and :173-178
Problem: after the window fires, the entry is gone while the request is in flight, so a second Cmd+Enter (permission: only if re-armed; question: Enter again) can open a second window and send again. The daemon takes the ask once (asks.rs:266, permissions.rs:421 give 404 on the second), so the first decision stays final and the only effect is an error toast.
Fix (optional): keep the key "sent" in the owner until the item leaves the inbox, or treat in-flight as busy.
