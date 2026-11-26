# Phase 3 migration review (0028_agent_provider.sql, 815a8d0..b1a6b37)

Engine: SQLite via sqlx.

Checked:
- Ordering: 0028 follows 0027, and no shipped migration was edited.
- Existing data: four nullable TEXT columns added with ADD COLUMN and no default. This is metadata-only in SQLite, with no rewrite and no constraint to violate. NULL reads as Claude, so existing rows keep their behaviour.
- Code consistency: every task SELECT (TASK_SELECT, get_task, the BEGIN IMMEDIATE read) lists the new columns. insert_task has 27 columns and 27 placeholders. SessionRecord SELECT and the attention SELECT include `agent`. All callers of session_from_row use SELECT or the attention query. Other raw INSERTs into tasks and sessions name their columns and rely on NULL.
- Tolerance: unknown agent names and invalid phase_agents JSON read as None, which means Claude. Old and new daemons can coexist on the same DB.
- Tests: migration_0028_leaves_existing_rows_as_claude runs 1..27, inserts a row, then applies 0028. The fresh-DB round-trip tests cover tasks and sessions.

[LOW] migrations/0028_agent_provider.sql:1
Problem: No down migration, which is consistent with the repo's forward-only convention. Rolling back to old code is safe, since old code ignores the extra columns.
Fix: None needed.

[LOW] crates/delilah-daemon/src/store.rs:900
Problem: An invalid phase_agents JSON value or an unknown agent name is silently read as Claude. A task could then run on Claude when it was configured otherwise, for example after a downgrade and upgrade.
Fix: Optionally log a warning on parse failure.

[LOW] crates/delilah-daemon/src/store.rs:283
Problem: set_agents overwrites all three columns, so a caller passing None clears them. This is probably intended.
Fix: Document that None clears the column.

VERDICT: ✅ SAFE
