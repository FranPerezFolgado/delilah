## WP-07 — done (with honest gaps)
Tasks:    T017 ✓ (observed), T018 ✓ (quota fixture constructed, source stated), T019 ✓, T020 partial (schema accepted and echoed in init.json_schema; result field NOT observed), T021 ✓, T022 partial (settings/hook mechanics found; a deny blocking a tool NOT observed), T023 partial (input format found; multi-turn NOT observed), T024 ✓, T025 ✓
Files:    crates/delilah-e2e/fixtures/agy/login.jsonl, login.stderr (real capture, OAuth challenge/state redacted), quota.jsonl (constructed)
          docs/archive/spikes/2026-11-26-antigravity-headless.md (new; findings a-g, version 1.5.18)
          specs/016-agent-providers/research.md ("Still open" resolved; D3, D6, D12 adjusted)
          docs/decisions.md (entry 107 = D1-D13 with ruled-out items)
Tests:    none (docs and fixtures)
Notes:
- The real agy on this machine had no usable login (log: "Auth mode is unspecified"), so no model turn ran. Things needing a model are marked not observed in the spike.
- Findings that change the design: (1) permissionOverrides is a PreToolUse hook output field, not a settings key; --settings accepts permissions{allow,deny,ask}, toolPermission, agentMode, rejects hooks; per-key it replaces the user's arrays. (2) Logged out = no init, one result ERROR, exit 1 after ~60 s, OAuth URL on stderr. (3) Token-source failure = init then hangs forever; need --print-timeout / turn limit. (4) After a result agy may not exit: kill the process group. (5) print_timeout gives status ERROR in -p mode but SUCCESS+empty response in stream-json input mode; read finished_reason. (6) SIGINT/SIGTERM: result ERROR "interrupted", exit 1, conversation id reusable; unknown --conversation id silently starts a new one (stderr warning). (7) Slash commands expand in print mode; read-only ones emit a command_result event; /save-session resolves; project workflow commands not confirmed. (8) Long-lived input format: {"event":"user","message":{"content":"..."}}; -p must be written -p=.
- Quota shape is constructed from agy's changelog text; replace with a real capture when one exists. Reset time not guaranteed.
- One probe command touching ~/.gemini was denied by the permission classifier and not retried; the user's profile was only read implicitly by agy itself (it loaded its own config). Scratch dirs and temp helpers removed; no leftover agy processes of mine.
- T042+ follow-up: deny rules via --settings are unverified for blocking tools; check on a logged-in run.
