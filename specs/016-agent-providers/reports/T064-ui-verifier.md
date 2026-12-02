## UI verification — Antigravity provider in preview slot 1 (fake-agy)
Driven with Playwright (no browser MCP available), page text only.
Setup: scripts/preview.sh does NOT pass DELILAH_AGY_BIN to the daemon (env -i whitelist), so the documented
recipe fails as written. Used a patched copy (KEEP list + DELILAH_AGY_BIN) and a wrapper running
target/debug/fake-agy --fake-dir <dir>. Fix needed: add DELILAH_AGY_BIN to the KEEP list in scripts/preview.sh.
Also: fake-agy --version prints the init JSON, so Settings shows "Installed · {json}" (fake artifact).
PASS 1 Settings > Agents: default-agent radios (Antigravity disabled while off), status Installed, opt-in toggle aria-pressed=false, warning text shown.
PASS 2 New task: Antigravity option disabled "(unavailable: turn it on in Settings)" while off; enabled after toggling on.
PARTIAL 3 Task created with antigravity: badge "Antigravity", tab "Main Antigravity". API conversation has "Hello from agy.", but the UI session is runtime=pty (chat_mode false) and shows an empty Terminal; Chat switch says "The session is already in that mode". Conversation text/steps not visible in UI. History says "Claude is waiting for you"; sessions row says "Claude". "tools" scenario not run.
FAIL 4 Change agent: header menu item "Switch to Claude Code..." is disabled "It is waiting for your answer" for the normal idle (waiting-for-user) state (TaskHeader.tsx busyReason). Daemon accepts it (CLI `task agent LIBRE-1 claude` -> new session, agent claude). Chain afterwards showed only "Main Claude", old antigravity session not listed. Side effect: it started a real Claude turn; stopped with `delilah done`.
FAIL 5 login/timeout Inbox text is English in Spanish UI ("Antigravity needs login: run `agy`...", "Antigravity: the turn timed out"). Quota OK in both: "Antigravity is out of quota; it resumes at 10:31" / "Antigravity agotó su cuota; se reanuda a las 10:31". Task page for login/timeout shows only the generic "finished its turn" text. Quota page body says "Claude reached its usage limit".
Console/network errors: none seen.
VERDICT: FAIL (1,2 pass; 3 partial; 4,5 fail)

## Round 2 (HEAD 8b18665, preview slot 1 --fresh, DELILAH_AGY_BIN via wrapper to fake-agy; Playwright, es-ES and en-US, page text only)
Rebuild: cargo build -p delilah-daemon -p delilah-cli -p delilah-e2e --features e2e (up to date). Preview now passes DELILAH_AGY_BIN.
PASS 3 Task with antigravity: badge/tab/sessions/history say Antigravity ("Antigravity principal" / "Main Antigravity", "Antigravity te espera"). Session is runtime=stream (chat; Chat/Terminal switch shown). Scenario ok chat shows "Hello from agy."; scenario tools shows steps "write_file /work/hello.txt -> Created hello.txt" and "run_command touch ran.txt -> Ran the command". No console/network errors.
PASS 4 Change agent: badge menu "Switch to Claude Code..." enabled on idle waiting task; confirm dialog -> new session. Sessions list: "Main" (Antigravity, Reopen) and "Main Claude" (Claude). API: antigravity closed, claude primary. (Side effect: a real Claude turn started; stopped with `delilah done`.) Minor: after the switch, the old "waiting for you" history row reads "Claude is waiting for you" (was "Antigravity" before).
PASS (with notes) 5 login/timeout: Inbox ES "Antigravity necesita que inicies sesión: ejecuta `agy` una vez en una terminal y vuelve a escribirle." / "El turno de Antigravity superó el tiempo límite. Puedes contestarle para que siga."; EN "Antigravity needs you to sign in: run `agy` once in a terminal, then write to it again." / "Antigravity's turn timed out. You can answer it to keep going." Task page for both still shows only the generic "The agent finished its turn and is waiting for you" (no login/timeout wording). Quota: task page and history work (paused, resumes at 11:14, ES+EN), but banner says "Claude reached its usage limit" for an Antigravity task, and the inbox "paused" item has text=None; the earlier "Antigravity is out of quota" inbox text was not seen this round.
Console/network errors: none.
VERDICT Round 2: PASS 3, 4; 5 PASS for Inbox ES/EN, PARTIAL on task page text and quota label ("Claude" on an Antigravity task).
