# T065 migration review: 0028_agent_provider.sql

Scope: crates/delilah-daemon/migrations/0028_agent_provider.sql, store.rs, store_sessions.rs vs specs/016-agent-providers/data-model.md.

[LOW] crates/delilah-daemon/migrations/0028_agent_provider.sql:2-5
Problem: An old binary against a migrated DB fails at `sqlx::migrate!().run` (VersionMissing 28); this is true of every migration and is handled by the documented path (decision 64, docs/development.md: DB backup before migrating, restore from backups/delilah-<prev>.db). Nothing in 0028 makes it worse. Data written after the upgrade (Antigravity tasks) is lost on restore.
Fix: Optional: mention in the release notes that a downgrade means restoring the backup.

[LOW] crates/delilah-daemon/src/store.rs (task_from_row, `phase_agents`)
Problem: Invalid JSON in phase_agents, or an unknown agent name (newer daemon), is silently read as None/Claude (`.ok()`). Consistent with the data model (unknown names rejected only at the API) and safe, but a corrupted value is invisible.
Fix: Optional: log a warn on parse failure.

[LOW] store.rs set_saving_mode
Problem: `phase_agents = CASE WHEN ?1 THEN phase_agents END` correctly clears on off and keeps on on; `agent` and `agent_model` stay (FR-016 satisfied, tested). No issue, noted for completeness. Rows where saving_mode is already 0 but phase_agents is set cannot exist from old data (column is new).

## Checked, no finding
- Numbering: main's latest migration is 0027_pr_per_url.sql; 0028 is next, no gaps, no shipped migration edited.
- SQL: four plain `ALTER TABLE ADD COLUMN` with no default/NOT NULL. In SQLite this is O(1) metadata only, no rewrite, no lock concern. Existing rows get NULL = Claude (FR-004). Matches data-model.md exactly. No down migration (repo convention is forward-only; reversible by ignoring the columns).
- Code consistency: TASK_SELECT, get_task and the BEGIN IMMEDIATE select all list agent, phase_agents, agent_model; insert_task has 27 columns and 27 placeholders and bind order matches; sessions SELECT, the attention select and insert_session include `agent` (12 columns/12 placeholders). Other raw `INSERT INTO sessions` (api_hierarchy.rs, jira_import.rs, tests) omit the column, which is fine (NULL).
- set_agents writes all three columns in one UPDATE, returns NotFound on zero rows; tested.
- Tests: migration_0028_leaves_existing_rows_as_claude migrates to 27, inserts a row, then runs 28 and checks NULLs (existing-rows case); round-trip tests cover tasks and sessions. I did not run the suite.
- sqlx offline cache: none (no .sqlx directory, only runtime `sqlx::query`, no `query!` macros). Nothing to regenerate. `sqlx::migrate!` embeds the directory at compile time, so a rebuild is needed after adding the file (normal cargo behaviour).
- Deploy order: new binary on old DB is the normal upgrade path; old code on new schema works as above.

VERDICT: ✅ SAFE
