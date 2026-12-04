# Security review: daemon, spec 025 (range 35c630f..HEAD, crates)

Verdict: no critical issues. 1 HIGH-leaning MEDIUM (unattended merge not pinned to a head), 2 MEDIUM, 3 LOW.
Counts: CRITICAL 0, HIGH 0, MEDIUM 3, LOW 3.

## Findings

[MEDIUM] crates/delilah-daemon/src/gh/mod.rs:433 (pr_merge), pr_api/armed.rs:235-250, pr_api/merge.rs:~118
Problem: The unattended merge is not pinned to a commit. The watcher decides "green" from the stored snapshot, then does
guard_account (network), pick_method (network) and `gh pr merge -- <url>` with no `--match-head-commit`. Any push in that
window (the agent addressing review comments/autofix, which this very spec encourages, or another person) is merged although
its checks never ran. The same applies to a head that changed after arming and whose new snapshot has not been stored yet.
Fix: Store `head` (snapshot.head, 40-hex validated) in MergeWhenGreen at arm time; in evaluate_one, drop the arm
(reason "head-changed") or at least require snapshot.head == the sha that was green, and pass
`--match-head-commit <snapshot.head>` in pr_merge (validate ^[0-9a-f]{40}$ / 64). Do it for the manual merge too.
Decision for the owner: drop on head change (safest, requires re-arm) vs. re-wait for green on the new head (current
behaviour de facto, but unpinned). Pinning with --match-head-commit is needed in both cases.

[MEDIUM] crates/delilah-daemon/src/store_prs.rs:~364 (cas_merge_when_green_waiting_to_merging), pr_api/armed.rs:100-111,125-137,225-233
Problem: Disarm/drop_arm keeps `state` as "waiting" and only sets `dropped`. The CAS tests `state = 'waiting'` only, so an
evaluation that read the arm before the person pressed cancel still wins the CAS on the dropped arm and merges after the
cancel (window = the whole evaluate pass; guard_account etc. are network calls only after the CAS, but the arm was read
earlier, in evaluate_armed). Also the stale-recovery path writes back `arm` (an old copy) with set_merge_when_green,
unconditionally, which resurrects an arm that was cancelled/dropped in between.
Fix: CAS with `AND json_extract(merge_when_green,'$.dropped') IS NULL`; make the stale reset a CAS too
(`WHERE state='merging' AND merging_at = <seen>`); make drop_arm/disarm conditional on the arm not being `merging`
by someone else (or accept it, documenting that cancel after the CAS cannot stop gh).

[MEDIUM] crates/delilah-daemon/src/pr_api/merge.rs:155-176 (guard_account), armed.rs
Problem: The account-change guard compares against a process-wide cache of the "account the tab showed", not against the
account that was signed in when the person armed. `user_fresh` overwrites the cache, so any other refusal path on the same
host (a manual Merge, a checks re-run, another PR's arm attempt) that gets "account-changed" refreshes the cache to the new
account; a later watcher pass on an already-armed PR then sees shown == now and merges with the switched (e.g. work)
credentials. After a daemon restart the cache is empty, so it fails closed ("account-unknown" -> dropped as merge-failed),
which is fine.
Fix: store the login in MergeWhenGreen at arm (`armed_by`) and compare it with user_fresh in evaluate_one; drop with
"account-changed" on mismatch. Map "account-unknown" to its own drop reason.

[LOW] crates/delilah-daemon/src/pr_api/review.rs:28-36,58-72
Problem: The `file` field is free text (up to 300 bytes, control chars rejected) written unquoted on the header line of the
prompt, so it can carry instruction text the comment quoting does not cover. The `text` is safely quoted per line with `>`
and control chars (ESC, CR, TAB) are rejected, so it cannot break out of the quoting or inject terminal escapes. U+2028/2029
are not control chars and are not split by `lines()`.
Fix: restrict `file` to a path charset (no spaces/colons/parens, or check it against the PR's changed files) and strip
Zl/Zp separators from text. Acceptable as is: the sender is the local person's own UI.

[LOW] crates/delilah-daemon/src/pr_api/checks.rs:41-52, dto.rs:64
Problem: `job_of` takes only the numeric job id from the check URL and does not check that the URL's host/owner/repo equal
the PR's; the rerun is sent to the PR's own repo, so a check whose URL points elsewhere just reruns an unrelated job id of the
PR repo (job ids are global, so harmless: gh refuses if not found). Only u64 reaches args; host and owner/repo come from the
stored row and are re-validated (charset, no leading `-`) in job_rerun, and `-R` is fixed. No injection.
Fix: optionally require the URL's host/owner/repo to equal row.host/owner_name.

[LOW] crates/delilah-daemon/src/pr_api/armed.rs:260-290
Problem: A failed merge (including network error or "account-unknown") drops the arm as `merge-failed`; fail-closed and
fine. A stale `merging` (>120 s) is retried even if gh actually merged slowly; the second gh call fails and the code
re-reads the PR and records "merged", so no double merge. No action needed beyond the head pin above.

## Checked and OK
- Only a person arms: set_merge_when_green(Some) is called from the arm route, the watcher (state moves only) and tests;
  pr_loop/autopilot/autofix contain no reference and a test enforces it. save_check does not touch the column (tested).
  The route is a PUT on the HTTP API like the rest of the daemon (same trust model as merge).
- gh args: pr_merge keeps https-only URL and `--`; job_rerun validates host and repo charsets and uses a numeric id.
- Unreadable arm JSON is treated as never armed (fail safe). Arm is removed when the PR is unlinked.
- review-comments: counts/sizes capped (50 x 2000 B, whole prompt fitted or 413 with nothing typed).
