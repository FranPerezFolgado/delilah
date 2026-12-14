## WP-01 — done
Tasks:    T002 ✓, T003 ✓, T004 ✓ (notice_kind kept as is, see Notes)
Files:    crates/delilah-daemon/src/inbox_policy.rs (new) — blocking/needs_you/life per ItemKind + tests
          crates/delilah-daemon/tests/fixtures/needs_you_kinds.json (new) — 13 kinds
          crates/delilah-daemon/src/inbox.rs — is_blocking() reads the policy; new ItemKind::needs_you()
          crates/delilah-daemon/src/lib.rs — registers `mod inbox_policy`
          specs/024-rebump-inbox-board/audit.md (new)
Tests:    inbox_policy::tests (needs_you fixture, blocking fixture unchanged, blocking subset of needs_you, life None iff needs_you, life constants, ALL has 20 kinds). `cargo test -p delilah-daemon`: 1176 pass, 1 flaky failure (preview::stop_and_wait_returns_once_the_group_is_gone..., passes alone; unrelated).
Notes:    Audit finding: failed, branch and base-stale items already exist in collect(); the gap is only that they are not counted (not in BLOCKING). No new item needed.
          notice_kind() was NOT moved to the policy: it maps stored strings to kinds, with no per-kind data; the policy table is per ItemKind. Signature unchanged.
          life() is pub(crate) with #[allow(dead_code)] until collect() uses it; Paused = 24h, PrOpened/TurnDone = 2d, all other non-needs_you kinds 7d (there is no separate "merged" kind; ParentTaskReady falls in 7d).
          ALL is #[cfg(test)] (unused otherwise).
