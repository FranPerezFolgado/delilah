## WP-12 — done (scope extended by the coordinator)
Tasks:    T054 ✓, T055 ✓ (via POST /runs), T056 ✓ (raw body), T057 ✓, T058 ✓, T059 ✓, T060 ✓
Files:    crates/delilah-daemon/src/projects.rs — `list_branches`, `GET /projects/{name}/branches` (default first, <=200) + 2 tests
          crates/delilah-daemon/src/attachments.rs (new) + lib.rs `mod attachments;` — `POST /tasks/{key}/attachments`: magic bytes png/jpeg/heic/webp, 10 MB (413 via DefaultBodyLimit + check), 415, 404 unknown task, 409 no workspace; stored in `<ws>/.delilah/attachments/<uuid>.<ext>`, line added to the repo's `info/exclude`; 2+1 tests
          crates/delilah-daemon/src/api.rs — routes; `CreateTask.base_branch` (optional) checked in create_task; device launches logged with device name; test (valid, unknown = 400, absent and "" = as today)
          crates/delilah-daemon/src/branching.rs — `checked_base` (absent stays None)
          crates/delilah-daemon/src/auth/class.rs — GET branches Read, POST attachments Launch (router-walk green)
          app/src/api.ts, api.test.ts — BranchList, AgentProvider, Template, `api.branches`, `api.agents` (Claude-only fallback on 404), `api.attachFile`, `base_branch`/`agent` on RunRequest, `base_branch` on NewBacklogTask, optional `ProjectSettings.templates`
          app/src/mobile/screens/New.tsx (+test), MobileApp.tsx (mount), mobile.css, i18n/en/mobile.ts
          ConfirmSheet.tsx untouched (children already enough)
Tests:    cargo test -p delilah-daemon: 1232 passed; tsc ok; vitest run: 1557 passed (137 files); build:mobile ok (148.7 KB gzip)
Extension: crates/delilah-core/src/project.rs — `templates: Vec<Template>` (<=20, name 1-40, text <=4000, serde default, deny_unknown_fields kept) + test; run.rs — `RunRequest.base_branch` -> `checked_base` -> `WorkspaceSpec.base` (subtask's parent base still wins; absent = today) + test; projects.rs test for templates PUT; desktop components/ProjectSettings.tsx (+test, i18n/en/ProjectSettings.ts) template editor; contracts/api.md says raw body.
Tests:    cargo test -p delilah-daemon 1234 passed; cargo test -p delilah-core 90 passed; tsc ok; vitest run 1558 passed; build:mobile ok earlier (148.7 KB), New.tsx unchanged in size terms.
Notes:
 - The phone launches through POST /api/v1/runs, which now honours base_branch end to end. "Guardar en backlog" does NOT store a base branch (no Task column, no migration added); New.tsx does not send it there. POST /tasks still validates an optional `base_branch` (CreateTask) but does not persist it.
 - No /api/v1/agents or `agent` field on this branch (spec 016 lives on main): client falls back to Claude-only on 404; `agent` is sent only when not Claude and ignored by this daemon.
 - Attachments: raw body (axum has no multipart feature); contracts/api.md updated. Phone uploads after the run and replies with the paths to the task's Claude session.
 - `api.attachFile` (not `attach`: that name is the parent-task call).
