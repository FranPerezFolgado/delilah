# Contract review: spec 025 daemon <-> app/src/api.ts (range 35c630f..HEAD)

Counts: CRITICAL 1, HIGH 0, MEDIUM 3, LOW 2.

## Findings

[BREAKING] POST /tasks/{key}/review-comments `side` values — crates/delilah-daemon/src/pr_api/review.rs:14-19 <-> app/src/api.ts:772 and app/src/reviewDrafts.ts:79-82
Problem: the daemon deserializes `side` as `add|del|ctx` (serde lowercase enum; plan.md:28 and data-model.md:4 say the same). api.ts types it `"old"|"new"` and `toSendable` emits `old`/`new`, so every real send is rejected by axum's Json extractor (422, non-ApiError body) and the drafts can never be sent. Daemon tests use add/del only, so nothing catches it.
Fix: change `ReviewDraftComment.side` to `"add"|"del"|"ctx"` and make `toSendable` pass the draft's side through. Add a daemon round-trip test with the exact JSON the UI builds.

[RISK] 409 `no-session` has no `reason` — pr_api/forward.rs:~178 (`ApiError::conflict("... has no agent session ...")`) <-> contract pr-review.md row 1
Problem: the contract lists `no-session` as a 409 reason, but forward::send returns a bare 409 with no `reason`, so the client can only match on the message. The paused case is fine (`resume_at` is set).
Fix: use `conflict_reason(msg, "no-session")` in forward::send. This is additive for other callers of send. Or drop `no-session` from the contract.

[RISK] PrView::with (arm always null) in ready, open and link — pr_api/ready.rs:50, open.rs:432, pr_api/mod.rs:182 vs list/merge/rerun/arm/disarm using PrView::of
Problem: the same PR has two shapes. The list, merge, rerun and arm routes read the arm column. ready, open and link answer `merge_when_green: null` whatever is stored.
- open: a new row cannot be armed, so it is harmless.
- link: `link_by_url` may return an existing row (a re-link of the same URL), which can carry an arm.
- ready: the PR may hold a `dropped: draft` arm that the list shows and the reply hides.
api.ts types all three replies as `PullRequest` with `merge_when_green?: ... | null`, and `markReady` returns it. If the UI splices the reply into its list, it will erase the armed or dropped badge until the next SSE refetch. The field is documented as "null/absent when never armed", which these replies break.
Fix: switch ready and link to `PrView::of(&app,&row,&ctx).await?`. It is one extra column read, and open can use it too for uniformity. Alternatively document that these replies are partial and have the UI refetch. `of` is preferred. merge.rs:495 (a test) uses `with` and is fine.

[RISK] Route-table test is weak for the new routes — crates/delilah-daemon/src/api.rs:~1255
Problem: `every_new_route_is_registered` only fails on a bare 404/405 without an `error` body. It would not catch a wrong verb being accepted, a wrong payload shape (as in the `side` bug), or a missing PUT/DELETE handler that answers a handler 404. The new entries do cover all 4 routes and methods, so registration itself is OK.
Fix: no change needed to the table. Add one contract test per route that checks status and `reason` values with the exact client JSON.

[LOW] `detail` meaning differs — dto.rs `duration_text` ("1m 30s") vs api.ts:766 comment "Extra text the check reports (its summary)"
Problem: only the comment is wrong. The type `string|null` is correct.
Fix: fix the comment.

[LOW] api.ts optionality of always-sent fields — `checks_total`, `checks_shown`, `rerunnable`, `detail`
Problem: they are optional in TS but always serialized by the daemon (`merge_when_green` too, as explicit null). This is the safe direction. Old snapshots lack `checks_total` in the stored JSON, and the daemon handles that (`#[serde(default)]` plus `.max(len)`).
Fix: none.

## Verified OK

- Additive only: `PrView.merge_when_green`, `CheckView` (the old check fields are flattened and keep their names) and `SnapshotView.checks_total/checks_shown` are all new, and nothing was renamed or removed. A dto test asserts the old names stay. Old clients ignore the extra keys, and an old client against a new daemon is fine. `Snapshot.checks_total` has `#[serde(default)]`. Migration 0028 is a nullable `ADD COLUMN`, so rollback is harmless.
- `MergeWhenGreen` TS matches `MergeWhenGreenView`: `method` (merge|squash|rebase), `armed_at`, `state` (kebab `waiting|merging`), `dropped {reason, at}|null`. `merging_at` is kept out of the view.
- Routes match the contract:
  - POST review-comments gives 204. The client's `post<null>` handles the empty body.
  - POST checks/rerun and PUT/DELETE merge-when-green give `PrView`.
  - PUT accepts an empty body or `{method?}`, and the client sends `{}`.
  - DELETE has no body, and `request` only sets the content-type header when there is a body.
- Status and reason values:
  - 413 `too-large`: `ApiError::too_large` with `reason="too-large"`. `ErrorBody.reason` is serialized, and `request()` reads `data.reason` into `ApiError.reason`, so the client can tell it apart.
  - 400 for invalid input (the 1-50 comment, 2000-byte and 300-byte limits are enforced).
  - Paused 409 carries `resume_at`, which the client reads.
  - 409 `merging` on arm and on disarm (a stale merging arm gets cancelled instead).
  - 409 reasons on arm: `not-read`, `not-open`, `draft`, `no-checks`, `method-not-allowed`, `account-*`, and live-subtasks as a refusal body.
  - Rerun: `not-rerunnable`, `account-unknown`, `account-changed`. A gh failure gives 502 with `reason=<gh class>`, the same as merge. The contract's "gh classes" is satisfied.
- Merge refactor: the manual merge keeps the same refusals in the same order (live-subtasks, account, snapshot checks, method). It now also clears the arm and answers through `PrView::of`. The reply shape is unchanged for old clients.
- SSE: `Topic::Prs` is emitted on arm, disarm, merge and rerun.
