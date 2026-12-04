# Audit: board statuses vs `collect()` (FR-001/002)

Board labels come from `app/src/vocab.ts` (`statusOf`) and `app/src/phases.ts`; items from
`collect()` in `crates/delilah-daemon/src/inbox.rs`.

| Board status | Source | Inbox item today | Counted as needs-you today | Gap |
|---|---|---|---|---|
| "Te espera" (`waiting-for-user`) | task status | `permission`/`question` per session; `waiting` when no session asked | yes (blocking) | none |
| "Error" (`failed`, `setup-failed`) | task status | `failed` (text = reason) | no: not in `BLOCKING` | counted: `failed` is not blocking, so badge/sidebar/tray miss it |
| Branch error (`branch_error`, task not terminal) | task field | `branch` | no | same: item exists, not counted |
| Branch behind its base | `base-stale` notice | `base-stale` (stored notice) | no | same: item exists, not counted; it also has no `since`-based expiry issue (needs you, never expires) |
| Session turn failed | attention | `error` | yes (blocking) | none |
| Agent stopped with commits | `suggest-review` | `suggest-review` | no | counted by the policy |
| Saving-mode step over | `handoff` | `handoff` | no | counted by the policy |
| Paused by usage limit ("En pausa") | task status | `paused` | no | not a "needs you": a notice, life 24 h |
| Merge conflict | none | none | no | out of reach (no signal); follow-up in decisions |

## Conclusion

All three named gaps (task failed, branch error, branch behind base) already produce an
item in `collect()`. The gap is the counting rule, not item generation: they are not in the
blocking set, so counters ignore them. WP-01 fixes it with `needs_you` in
`inbox_policy.rs` (8 blocking + `failed`, `branch`, `base-stale`, `suggest-review`,
`handoff`), pinned by `tests/fixtures/needs_you_kinds.json`. No new item is needed in
`collect()` for FR-001/002; merge-conflict detection stays a follow-up.
