# Phase 2 architecture review (edf4597..HEAD, plan decisions 1 and 5)

Verdict: sound shape, no CRITICAL/HIGH. 0 CRITICAL, 0 HIGH, 2 MEDIUM, 3 LOW.

[MEDIUM] crates/delilah-daemon/src/inbox_policy.rs:11
Problem: `ALL` (cfg(test), 20 entries) is hand-maintained and the fixture tests iterate it, so a new ItemKind variant silently escapes the needs_you/blocking fixture checks. `all_lists_every_kind_once` hardcodes 20 and only dedups sorted names, so it proves neither completeness nor uniqueness against the enum.
Fix: add an exhaustive `match` (no wildcard) over ItemKind in a test helper, or make `ALL` derive from a macro/strum-style list next to the enum in inbox.rs, so the compiler forces an update.

[MEDIUM] crates/delilah-daemon/src/inbox_policy.rs:55 and crates/delilah-daemon/src/inbox.rs:203
Problem: the Rust/TS kind lists are duplicated (blocking: 8 kinds in Rust, BLOCKING in api.ts; needs_you: 13 in Rust, NEEDS_YOU in api.ts, plus the fixture JSON as a third copy). Sync is enforced only by the fixture tests, which is acceptable and consistent with the existing blocking_kinds pattern. But NEEDS_YOU in api.ts re-lists the 5 extra kinds by hand, and the `is_blocking` doc in inbox.rs still says it mirrors BLOCKING without mentioning the policy module.
Fix: keep the fixture-pinned approach (do not add codegen: YAGNI). Update the stale doc comment in inbox.rs to point at inbox_policy.rs. Phase 3's needsYou.ts must import NEEDS_YOU and not re-declare it.

[LOW] crates/delilah-daemon/src/inbox_policy.rs:63-64
Problem: `#[allow(dead_code)]` sits between two doc-comment blocks, splitting the doc of `life` and putting the "not read yet" note in the rustdoc. Also `ItemKind::needs_you` in inbox.rs may be unused until WP-03.
Fix: put the attribute directly above the fn after the full doc, as a plain `//` TODO comment; drop it when WP-03 lands.

[LOW] crates/delilah-daemon/src/inbox_policy.rs:67 vs inbox.rs:203
Problem: inconsistent access: blocking/needs_you are exposed as ItemKind methods that wrap policy free functions, while `life` is only a free function. Thin wrappers (is_blocking, needs_you) add a layer, but they keep the public signature stable, as plan decision 1 says, so the boundary is justified.
Fix: pick one style for callers (methods on ItemKind via the wrappers, including `life`), or call the policy functions directly from collect() and keep only is_blocking as the compat shim.

[LOW] plan.md decision 1
Problem: the plan says `notice_kind()` "reads the table"; it is unchanged (it maps strings to kinds and does not need the policy). Not a defect, but the plan text is now inaccurate.
Fix: amend the plan sentence.

Module boundary: a separate inbox_policy.rs (about 60 lines of logic) is small and proportionate; it depends on inbox::ItemKind while inbox.rs calls back into it, a benign intra-crate cycle. No needless abstraction beyond the wrappers above.
