## Spec compliance - Phase 2 (WP-01, WP-02)

Covered:
- FR-001/002 (audit part, T002): specs/024-rebump-inbox-board/audit.md lists board statuses vs collect(); the 3 gaps (failed, branch error, base behind) already yield items and are now counted via needs_you. Merge conflict recorded as out of reach.
- FR-011 (contract): `expires_at?: string` in app/src/api.ts:719. Additive. (Daemon-side field in api.rs is not in this phase.)
- FR-016 (partial, list only): NEEDS_YOU in app/src/api.ts:749; fixture needs_you_kinds.json; tests inbox_policy.rs `needs_you_kinds_match_the_shared_fixture`, vocab.test.ts "NEEDS_YOU equals the daemon fixture". The shared rule, unit labels and consumers belong to later WPs (plan 5).
- Plan 1 / T003-T005: inbox_policy.rs has needs_you/blocking/life; inbox.rs is_blocking() reads it; module registered in lib.rs; blocking_kinds.json unchanged and still tested.

Missing: none for this phase.

Extra: ItemKind::needs_you() in inbox.rs (pub, no caller yet) and life() with #[allow(dead_code)]; both are staged for WP-03, so acceptable.

Deviates:
- [HIGH] FR-012: inbox_policy.rs life() gives a 7 d life to every non-needs_you kind (the `_ => 7 days` arm). Review (ItemKind::Review) and Autopilot (autopilot-pause) are not in needs_you, so both get an expiry. FR-012 says review and autopilot-pause items MUST have no expires_at. The test `lives_follow_the_policy` does not cover them. It will bite when WP-03 applies life(). Fix: make the life table explicit for notices only (paused, pr-opened, turn-done, parent-task-live/ready, plus any stored notice), and return None for Review, Autopilot and other non-notices. Alternatively, put Review and Autopilot in a never-expires set and test it.
- [LOW] T004 says notice_kind() should read the policy. It was not changed (it maps strings to kinds, with no per-kind data). Harmless, but the task wording is not met literally.

Untested: life() for Review/Autopilot (see above); ItemKind::needs_you() wrapper.

VERDICT: ⚠️ GAPS
