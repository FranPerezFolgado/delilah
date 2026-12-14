## WP-03 — done
Tasks:    T010 done, T011 done

Files (all under app/src):
- components/BoardView.tsx — subtask crumb "↳ n" (LIBRE- dropped, tooltip and aria-label "Subtask of KEY"); parent pill instead of the status badge, badge kept when failed or setup-failed.
- components/BoardView.css — .kcard-parent-key, .kcard-parent.
- components/PrView.tsx — subtask base strip (behind count + Update branch / Up to date, reloads on `prs`, result or refusal in a toast); parent open draft shows "Mark ready" disabled with the reason until subtask_progress.ready. PrCard prop `readyHint` is now `parentReady: boolean | null`. Base status is stored with its owner so it never shows on another task.
- components/PrView.css — .pr-base-strip.
- i18n/en/BoardView.ts, i18n/en/PrView.ts — new strings.
- components/BoardView.test.tsx, components/PrView.test.tsx — new tests.

Tests:    added (new ones seen failing before the implementation)
- Board: subtask card names its parent and still opens; parent card shows merged/counted instead of status; failed parent keeps status; normal card has no hierarchy marks.
- PrView (spec 026): behind + update; refused update; up to date + reload on prs; nothing while unknown; nothing asked for a normal or queued task; disabled Mark ready with reason, then enabled.
- `npx vitest run`: 1808 passed, 8 failed, all in components/TaskMenu.test.tsx (another package, in progress).
- `npx tsc --noEmit`: 2 errors, both in components/TaskMenu.test.tsx; none in these files.

Notes:
- The disabled "Mark ready" is a plain row, not a dismissable notice, so it stays visible. The enabled hint is unchanged (dismissable).
- The strip reuses the "Actualizar rama" and "La rama ya estaba al día / Rama actualizada…" keys from i18n/en/TaskScreen.ts (dictionaries are merged globally). If TaskScreen drops them, the coverage test will flag it.
- Parent cards keep their mini phase bars in phase columns: the spec only replaces the status. Decide if they should go, since a parent has no agent.
- A parent without `subtask_progress` (older daemon) keeps the plain status and shows no ready row.
- The strip also shows on a done subtask if the daemon can still compute its base status.
- Not checked visually in a preview (T013).

## Follow-up: coordinator decision on phase bars
- Parent task cards no longer show the mini phase bars (BoardView.tsx); this replaces the note above about keeping them.
- Test added (seen failing first): "a parent card has no phase bars".
- `npx vitest run`: 1836 passed (145 files). `npx tsc --noEmit`: clean.
