# Migration review: 0028_pr_merge_when_green.sql

Scope: git diff 35c630f..HEAD, migration + crates/delilah-daemon/src/store_prs.rs.

Migration: `ALTER TABLE pull_requests ADD COLUMN merge_when_green TEXT;` (nullable, no default). SQLite, sqlx::migrate! (store.rs:82).

## Checks
- Ordering: 0028 follows 0027 on rebump-2026-12 and main. 0027 was not edited. OK.
- Existing data: nullable ADD COLUMN is a metadata-only change in SQLite, no rewrite and no backfill. Existing rows get NULL, which the code reads as "never armed" (test merge_when_green_column_exists_and_is_null_for_existing_rows). OK.
- Code: the column is read and written only by set/get/cas helpers. They don't use SELECT * or positional mapping, so PrRow is unaffected. save_check never writes the column (tested). unlink_pr deletes the row, so the arm goes with it (tested). Unparseable JSON is logged and treated as none. OK.
- CAS uses json_set/json_extract (SQLite JSON1, built in to the sqlx bundled build) and trusts rows_affected. OK.
- Deploy order: old code ignores the extra column, so the migration is safe under a rollback. The new code needs the migration, and it runs at startup. OK.
- Reversibility: additive only, with no down migration (the project has none). Acceptable.

## Findings

[MEDIUM] crates/delilah-daemon/migrations/0028_pr_merge_when_green.sql:1
Problem: Numbering collision risk. Branches 016-agent-providers (0028_agent_provider.sql) and 018-mobile-ui (0029/0030) already hold 0028+ on lines that are not rebump-2026-12. Specs B/D (claude/spec-b-task-778521, claude/spec-d-inbox-ca59f5) have no new migration yet, but if either adds 0028 and merges first, sqlx fails with a duplicate-version error at build or startup. If both were applied under different names, sqlx would also raise VersionMismatch or Missing on a DB that already holds the other 0028.
Fix: Keep a single numbered-migration owner on rebump-2026-12. Before each merge into the parent, run `git ls-tree --name-only rebump-2026-12 crates/delilah-daemon/migrations/ | tail`, and if 0028 is taken, rename this file to the next free number (git mv, change nothing else). The only code reference is the comment in packages.md, so a rename is cheap. Do it before anything ships. Previews that applied the old number need `scripts/preview.sh --fresh` (docs/development.md:140). If B/D need a column, tell them to take 0029 and 0030 or higher now, so the order is fixed up front. Also warn about 016 and 018, which will collide when they merge: whichever lands second renumbers.

[LOW] crates/delilah-daemon/src/store_prs.rs (MergeWhenGreen)
Problem: The JSON blob has no CHECK(json_valid(...)) and the DB doesn't validate the shape. Corrupt data is only tolerated at read time.
Fix: Optional. Leave as is, since it is written only by typed code and the reader is tolerant.

[LOW] tests
Problem: There is a test on a fresh DB, and the existing-row case is only partly covered (the column is checked on a freshly migrated DB, not on a DB migrated up to 0027 and then 0028 with rows). store.rs:1116 and :1197 show the harness for partial migration exists.
Fix: Optional. Add one test that migrates to 0027, inserts a PR row, applies 0028, and asserts NULL.

VERDICT: ⚠️ NEEDS CARE (the SQL is safe; only the renumber check before merge is needed)
