# Contract: Spec E additions (api.rs ↔ api.ts)

| Method + path | Body | Success | Refusals (409 `reason`) |
|---|---|---|---|
| POST `/api/v1/tasks/{key}/review-comments` | `{comments:[{file,line,side,text}]}` | 204 | `no-session`, paused (`resume_at`), 400 invalid, 413 `too-large` |
| POST `/api/v1/tasks/{key}/prs/{id}/checks/rerun` | `{name}` | `PrView` | `not-rerunnable`, `account-unknown`, `account-changed`, gh classes |
| PUT `/api/v1/tasks/{key}/prs/{id}/merge-when-green` | `{method?}` | `PrView` (merged if already green) | merge's refusals (`not-open`, `draft`, `method-not-allowed`, `account-*`, `live-subtasks` as in merge) plus `no-checks` |
| DELETE same path | none | `PrView` | none |

`PrView` adds `merge_when_green: {method, armed_at, state, dropped}|null`; checks add `rerunnable`, `detail`; snapshot adds `checks_total`, `checks_shown`. All new fields optional for old clients. SSE: `Topic::Prs` after every change.

## Merge-when-green: `dropped.reason` values

`closed`, `merged`, `draft`, `changes-requested`, `account-changed` (the gh login on the PR's host is no longer the one signed in when the arm was made), `head-changed` (the PR head is no longer the commit that was armed; re-arm to merge the new one), `method-not-allowed`, `merge-failed`, `cancelled`. The unattended merge is pinned with `gh pr merge --match-head-commit <armed head>`.
