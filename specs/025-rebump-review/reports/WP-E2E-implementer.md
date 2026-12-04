## WP-05/08/11 — done
Tasks:    T013 ✓, T018 ✓, T026 ✓
Files:    app/e2e/pr.spec.ts — 3 scenarios + helpers (openPrWith, setChecks, setHead, freeTask, openChanges, openTask); no other file touched
Tests:    "review comments: five drafts survive a reload...", "a failed check with a job URL can be retried; one without has no button", "merge-when-green: arm shows the banner, cancel clears it, a new commit drops it with its reason".
          cd app && npx tsc --noEmit && npx playwright test e2e/pr.spec.ts -> 4 passed (incl. the existing one)
Notes:
- Harness = real daemon + scripts/fake-gh.sh (JSON files), not route mocks.
- scripts/fake-gh.sh has no `run rerun`: T018 intercepts only the POST .../checks/rerun with page.route, rewrites the fake PR json (check in progress) and answers 200; the UI refresh is real. Adding `run rerun` to fake-gh.sh would allow a fully real scenario (OUT OF SCOPE here).
- T013: the send is intercepted with page.route (409 no-session first -> drafts kept; then 204 -> one request with 5 comments, drafts cleared, still cleared after reload); the real daemon send path is not exercised.
- T026: arm/cancel/head-changed use the real daemon and watcher (PR poll 1 s); cancelled shows no text; head-changed text "Se detuvo: llegó un commit nuevo".
- The "Cambios" tab is reached via "Abrir cambios" which only shows with the task in phase review (set via API).
- One CSS hook used (.dl.add, commented), since diff rows have no role.
