## WP-10 — done
Tasks:    T039 ✓, T040 ✓, T041 ✓, T042 ✓, T043 ✓, T044 ✓, T045 ✓
Files:    crates/delilah-daemon/src/actions.rs — `stop_all` (+ test): every live Claude session in state Working is stopped through `conversation::stop`; returns `{stopped}`; failures skipped
          crates/delilah-daemon/src/api.rs — route `POST /api/v1/sessions/stop-all`
          crates/delilah-daemon/src/auth/class.rs — row `("POST","/api/v1/sessions/stop-all", Answer)`
          app/src/api.ts, api.test.ts — `api.stopAll()` + test
          app/src/mobile/components/cards/{PermissionCard,QuestionCard,PlanCard,DoneCard}.tsx, useAnswer.ts, CardStatus.tsx, cards.test.tsx (new)
          app/src/mobile/components/ConfirmSheet.tsx (new, shared bottom sheet)
          app/src/mobile/screens/Inbox.tsx, Inbox.test.tsx (new); MobileApp.tsx mounts Inbox with the live feed
          app/src/i18n/en/mobile.ts — Bandeja/card strings
Tests:    stop_all_stops_only_the_working_claude_sessions; api stopAll; cards.test (permission approve/deny/pending/error/stale, question instant/free text/error, plan confirm/decline, done open/dismiss/stale); Inbox.test (filters, ask answered elsewhere disappears, answered card leaves Esperan and stays as result in Todo, dismiss, stale disables, + Idea, Parar todo count/confirm/error/absent).
          cargo test -p delilah-daemon: 1224 passed (router-walk green); tsc ok; vitest run 1512 passed; build:mobile ok (96.2 KB gzip).
Notes:    - Backend test was written with the code (its first run failed on a FK in my test setup, not a RED on behaviour).
          - "Running" = Claude + LiveState::Working; the client count (Parar todo) uses the same rule from GET /sessions (live && kind claude && state working); row hidden at 0.
          - Plan card: Approve plan = handoff `confirm`, Ask changes = handoff `decline` (stays in the session). It does not check the handoff stage; the daemon's refusal is shown on the card.
          - Esperan = BLOCKING kinds + handoff; every other kind renders as DoneCard (open task / dismiss). Permission/question cards have no dismiss.
          - Idea: `createTask({title, project, free:true})`; project select only if >1 project.
          - OUT OF SCOPE: app/src/mobile/mobile.css has no rules for the new classes (m-card, m-actions, m-sheet, m-filter, m-question, m-stop-all, m-inbox); buttons use the desktop `btn`/`btn-p` classes so it is usable but unstyled as a sheet/card. Needs a CSS pass (inline styles are forbidden by inline-style.test).
          - Spanish key "Descartar" is taken by the desktop ("Discard"); used "Quitar de la bandeja" instead.
