## Spec compliance — Phase 3 (US1: WP-03, WP-04), range a7335e4..HEAD

Covered:
- FR-002 (items): task failed, branch error, base behind already produced items in collect() (audit.md); WP-03 only adds `needs_you()` assertions in crates/delilah-daemon/src/inbox.rs (branch ~1121, failed ~1310, base-stale ~1378). Acceptable for generation. Merge conflict recorded as out of reach (inbox.rs doc comment), as FR-002 allows.
- FR-003 (partly): InboxView.tsx:376-381 renders a "Listo para revisar" block for review/suggest-review, with Changes/PR actions (PR only if pr present); tests in InboxView.test.tsx "ready for review".
- FR-004: not touched in this phase; existing tests (branch error cleared, notice dismissed) cover removal.

Missing:
- [HIGH] FR-003 / US1 scenario 3 "shows the green checks": the green icon is unconditional for every review/suggest-review item (InboxView.tsx:376). No checks data is on the item, so it shows green for red, pending or absent checks. This is a false signal, not a checks result. Either carry checks status on the item (daemon + api.ts) or show no green check and record the deviation in the plan/decisions. T009 and the spec say "green checks".
- [MEDIUM] FR-003 "agent's own summary": the text shown is item.text ("Cambios listos: N archivos" in the test), which looks daemon-generated, not written by the agent. Not verified that any item kind carries the agent's summary.
- [MEDIUM] FR-003 scope: suggest-review items (agent stopped with commits, no PR/checks known) get the same "Listo para revisar" label as review, though the spec condition is "checks green, a PR open or changes to review". Defensible for "changes to review", but it adds to the false-green problem.

Deviates:
- [HIGH] FR-001 / SC-001 / T008: the "board parity" test (InboxView.test.tsx ~543-560) is a hardcoded table (status -> kind -> "Open the task") that renders a hand-built item. It does not compare board statuses with items from collect() or any daemon output, so it cannot fail if the daemon stops producing an item. It also only checks that "Open the task" is present. It doesn't compare with the task screen's primary action (spec: "same primary action"). Branch error, base-stale and setup-failed-with-branch rows are absent, so SC-001 "100% in an automated comparison over all blocking states" is not met. The daemon side (needs_you asserts) checks a counting predicate, not board-vs-inbox parity for a task in each state.
- [LOW] The `.ib-ready` markup is placed for all kinds under item header, with no resolve/disappear behaviour test for it (scenario 4).

Extra: none.

Untested: green check tied to real checks (cannot exist); scenario 4 for review items; "same action as the task screen" (retry/update branch) for branch and base-stale items.

Verdict on WP-03 (pin-only): satisfies FR-002 item generation, since items already exist and the assertions pin the counting policy. It does not satisfy FR-001/SC-001 without a real cross-check (that sits in T008, which is weak).

VERDICT: ⚠️ GAPS (2 HIGH, 2 MEDIUM, 1 LOW)
