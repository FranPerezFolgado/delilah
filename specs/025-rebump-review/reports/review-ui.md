# UI verification, spec 025 (preview slot 4, fake gh, English and Spanish UI)

PASS  Changes tab: "+" appears on hover and on keyboard focus (focus ring), Enter opens the box; comments on context, added and removed lines; bar "N unsent comments" / "No comments"; "Remove comment" lowers the count; 3 drafts survived a reload. Send was not exercised (would reach a live agent session; covered by e2e).
PASS  PR tab checks: "Checks · N", summary "2 checks failing", status marks are glyph + word (diamond failed, dot passed, ring in progress, dash skipped), "Retry" only on the rerunnable failure (job URL), none on the external one. "35 more checks are not shown" with 135 total / 100 listed. Retry click not run (fake gh has no `run rerun`; e2e stubs it).
PASS  Merge when green: dialog names PR, method, "only while Delilah is open"; armed banner with Cancel; Cancel disarms with no reason; new head commit drops it with "Stopped: a new commit arrived"; "Merge" disabled with reason ("Some checks are failing" / "The checks haven't passed yet"); armed + checks turning green merged the PR with no click and the task went to done; failing merge showed "The automatic merge failed and was cancelled" with "Method: ..." kept.
PASS  Layout at 860 px (no horizontal scroll, both themes), no console errors from the feature, dark theme text readable.

ISSUES
1. Armed banner never reads "Waiting for checks" (spec US3 sc.4): PrView.tsx:487 renders <ArmedBanner> without the `ci` prop, so waitingForChecks is always false; with failing or running checks it says "Will merge when everything is green". The unit test passes `ci` directly, so it does not catch it.
2. Two buttons are both named "Comment on line 3" (removed line 3 and added line 3): ambiguous for screen readers.
3. A stale dropped reason ("Stopped: a new commit arrived") stays visible after the PR changes state (still shown with only running checks) until another event.
4. One 409 console resource error on opening the task screen; not traced to the feature (probably the session/agent).
5. Dialog said "merge commit" because my fake repo allowed both methods; with squash only it would say squash (not a bug).

NOT CHECKED: native-only features; computed contrast ratios (my script mis-measured the status marks, judged visually only); keyboard-only run of the PR tab (buttons are native; Tab order on the Changes comment box is textbox, Cancel, Add); send to agent.
SCREENSHOTS: docs/redesign/despues/Tarea-pr-revision-{pr,cambios}-{claro,oscuro}[-860].png. The PR ones show failing checks with an armed banner. The Changes ones show the diff with "No comments", because the draft comments live in the browser I drove, not in the capture browser.
