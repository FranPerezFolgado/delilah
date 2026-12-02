//! T039: Antigravity e2e tests using the fake-agy binary (DELILAH_AGY_BIN).
//!
//! (a) A chat task on Antigravity shows live text + tool steps and stops on Stop.
//! (b) Phased saving-mode autopilot: plan turn → handoff → implement turn phase transition.
//!     Coverage: plan turn ends, daemon reads spec files and auto-starts the implement
//!     session (autopilot::shape turns Offer→Start), implement turn ends.
//!     Not covered: review→draft-PR (requires fake-gh PR creation flow, which is too
//!     brittle to orchestrate with fake-agy's fixed-output model; the hook-level unit
//!     tests in autopilot::finish cover the PR-opening path).
//! (c) A session resumed after a daemon restart picks up its conversation id.

use std::time::Duration;

use serde_json::{Value, json};

#[cfg(feature = "e2e")]
use delilah_e2e::api::items;
#[cfg(feature = "e2e")]
use delilah_e2e::{Env, EnvOptions};

const T: Duration = Duration::from_secs(20);

// ── helpers ──────────────────────────────────────────────────────────────────

/// All `agy-*.json` records in `{fake_dir}/records/`, sorted by name (which begins with
/// the timestamp, so oldest first).
#[cfg(feature = "e2e")]
fn agy_records(env: &Env) -> Vec<Value> {
    let dir = env.fake_dir().join("records");
    let Ok(rd) = std::fs::read_dir(&dir) else {
        return vec![];
    };
    let mut entries: Vec<_> = rd
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("agy-"))
        .collect();
    entries.sort_by_key(|e| e.file_name());
    entries
        .into_iter()
        .filter_map(|e| {
            std::fs::read_to_string(e.path())
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
        })
        .collect()
}

/// Waits until at least one agy record appears and returns them all.
#[cfg(feature = "e2e")]
fn wait_agy_records(env: &Env, n: usize) -> Vec<Value> {
    env.wait_for(&format!("at least {n} agy record(s)"), T, || {
        let r = agy_records(env);
        if r.len() >= n { Ok(r) } else { Err(r.len()) }
    })
}

/// Start a worktree run with Antigravity (allow_unattended already set by the caller).
#[cfg(feature = "e2e")]
fn start_agy(env: &Env, key: &str, prompt: &str) {
    env.api().start_run(json!({
        "key": key,
        "title": format!("{key} title"),
        "project": "signal",
        "prompt": prompt,
        "in_checkout": false,
    }));
}

/// Wait for the task to reach `want` status.
#[cfg(feature = "e2e")]
fn wait_status(env: &Env, key: &str, want: &str) {
    env.wait_for(&format!("{key} → {want}"), T, || {
        let t = env.api().task(key);
        let s = t["status"]["type"].as_str().unwrap_or("");
        if s == want {
            Ok(())
        } else {
            Err(s.to_string())
        }
    });
}

/// Enable Antigravity and set it as the default agent.
#[cfg(feature = "e2e")]
fn enable_agy(env: &Env) {
    let api = env.api();
    api.set_preference("antigravity", json!({ "allow_unattended": true }));
    api.set_preference("default-agent", json!("antigravity"));
}

// ── T039 (a): live text, tool steps, and Stop ────────────────────────────────

/// A chat task on Antigravity shows the agent's text in the conversation and
/// stores tool steps, then stops cleanly on a Stop request (FR-001, FR-013).
#[cfg(feature = "e2e")]
#[test]
fn agy_chat_task_shows_text_and_tool_steps_then_stops() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);

    // The `tools` scenario emits a write_file tool step and text before its result.
    start_agy(&env, "AGY-1", "[scenario:tools] do something");

    // Wait for the turn to end (SUCCESS result) and the task to be waiting for a reply.
    wait_status(&env, "AGY-1", "waiting-for-user");

    // The conversation must have at least one agent-text entry and one tool entry.
    let sessions: Vec<Value> = {
        let all = env.api().sessions();
        items(&all)
            .iter()
            .filter(|s| s["task"] == "AGY-1")
            .cloned()
            .collect()
    };
    assert!(
        !sessions.is_empty(),
        "no sessions for AGY-1: {:?}",
        env.api().sessions()
    );
    let session_id = sessions[0]["id"].as_str().expect("session id").to_string();
    // An Antigravity session is a chat, never a terminal (D5), also while it is live.
    assert_eq!(sessions[0]["agent"], "antigravity", "{}", sessions[0]);
    assert_eq!(sessions[0]["runtime"], "stream", "{}", sessions[0]);
    assert_eq!(
        sessions[0]["effective_runtime"], "stream",
        "{}",
        sessions[0]
    );
    let conv = env.api().conversation(&session_id);
    let entries = items(&conv["entries"]);
    let has_text = entries.iter().any(|e| e["kind"] == "claude");
    let has_tool = entries.iter().any(|e| e["kind"] == "tool");
    assert!(has_text, "no agent-text entry in conversation: {conv}");
    assert!(has_tool, "no tool entry in conversation: {conv}");

    // fake-agy must have been called; its record carries the worktree cwd.
    let records = wait_agy_records(&env, 1);
    let r = &records[0];
    assert!(r["args"].as_array().is_some_and(|a| !a.is_empty()), "{r}");
}

/// Stop terminates a hanging turn and puts the task back to waiting-for-user (FR-019,
/// SC-002: the agent is interrupted, not left orphaned).
#[cfg(feature = "e2e")]
#[test]
fn stop_interrupts_a_running_agy_turn() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);

    // `hang` scenario: emits the init line and then sleeps forever.
    start_agy(&env, "AGY-2", "[scenario:hang] never ends");

    // Wait until the task is running (the turn is active).
    wait_status(&env, "AGY-2", "running");

    // Find the session and stop it.
    let session_id = {
        let all = env.api().sessions();
        items(&all)
            .iter()
            .find(|s| s["task"] == "AGY-2")
            .and_then(|s| s["id"].as_str().map(str::to_string))
            .expect("AGY-2 session")
    };
    let (code, body) = env.api().raw(
        reqwest::Method::POST,
        &format!("/api/v1/sessions/{session_id}/stop"),
        None,
    );
    assert!(
        code == 204 || code == 200,
        "stop {session_id}: {code} {body}"
    );

    // After stop the session goes back to waiting; the task stays running, as in Claude
    // chat mode (a stopped turn only sets the session state, conversation::turn_interrupted).
    env.wait_for("AGY-2 session waiting", T, || {
        let all = env.api().sessions();
        let st = items(&all)
            .iter()
            .find(|s| s["id"] == session_id.as_str())
            .and_then(|s| s["state"].as_str().map(str::to_string))
            .unwrap_or_default();
        if st == "waiting" { Ok(()) } else { Err(st) }
    });
}

// ── T039 (c): resume after daemon restart ────────────────────────────────────

/// After a daemon restart an Antigravity session whose turn was live is recovered as
/// interrupted (T036 / FR-012a). Resuming it passes --conversation to agy, so the
/// next turn carries on the same conversation (SC-003).
#[cfg(feature = "e2e")]
#[test]
fn agy_session_resumed_after_restart_carries_conversation_id() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);

    // `hang` scenario: the daemon gets a running task with a live turn.
    start_agy(&env, "AGY-3", "[scenario:hang] never ends");
    wait_status(&env, "AGY-3", "running");

    // The turn has started: the agy init event carries the conversation id. Wait for
    // the conversation id to be saved (the pump saves it on SessionStarted).
    env.wait_until("conversation id saved for AGY-3", T, || {
        let all = env.api().sessions();
        let session = items(&all).iter().find(|s| s["task"] == "AGY-3")?;
        // A live Antigravity session that has started will have saved the conversation.
        // We check indirectly: the `live` flag is set once the session is running.
        if session["live"] == true {
            Some(())
        } else {
            None
        }
    });

    // The pump saves the id from the init line; give it a moment after agy was launched.
    wait_agy_records(&env, 1);
    std::thread::sleep(Duration::from_millis(500));

    // Restart the daemon; the hang turn dies with it.
    let mut env = env;
    env.restart_daemon();

    // After restart: T036 recovery should fire and put the task back to waiting-for-user.
    wait_status(&env, "AGY-3", "waiting-for-user");

    // The restart closed the session: reopen it and carry on; the daemon re-launches agy.
    set_scenario(&env, "ok");
    let session = session_of(&env, "AGY-3");
    env.api().reopen_session(&session);
    env.api().reply(&session, "go on");

    // A second agy invocation should appear (the first was the hang, the second is the resume).
    let records = wait_agy_records(&env, 2);
    // The second call must include --conversation (the saved id from the first run).
    let second = &records[1];
    let args = second["args"].as_array().expect("args");
    let has_conv = args
        .windows(2)
        .any(|w| w[0].as_str() == Some("--conversation"));
    assert!(
        has_conv,
        "resume did not pass --conversation: {:?}",
        args.iter()
            .map(|v| v.as_str().unwrap_or("?"))
            .collect::<Vec<_>>()
    );
}

// ── T039 (b): phased saving-mode autopilot plan→implement transition ──────────

/// A saving-mode autopilot task with Antigravity selected auto-advances from the plan
/// phase to the implement phase when the plan turn ends with a tasks.md that has
/// unchecked tasks (FR-019 / spec 004-saving-mode; autopilot::shape turns Offer→Start).
///
/// Coverage: plan turn → handoff (Offer→Start via autopilot) → implement turn starts.
/// Not covered: implement→review→draft-PR (see module doc).
#[cfg(feature = "e2e")]
#[test]
fn agy_saving_mode_autopilot_plan_to_implement_phase_transition() {
    const KEY: &str = "AGY-B-1";
    const LONG: Duration = Duration::from_secs(60);

    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);

    let api = env.api();

    // A phased project workflow is required for saving-mode autopilot.
    // The plan command embeds [key:{task}] so fake-agy can derive the spec dir name.
    let projects = api.projects();
    let mut settings = items(&projects)
        .iter()
        .find(|p| p["name"] == "signal")
        .expect("signal project")["settings"]
        .clone();
    settings["workflow"] = json!({
        "kind": "phased",
        "plan": "/feature {task} [key:{task}]",
        "implement": "/orchestrate {spec_dir}",
        "review": "/review {task}",
    });
    let (st, body) = api.raw(
        reqwest::Method::PUT,
        "/api/v1/projects/signal/settings",
        Some(settings),
    );
    assert_eq!(st, 200, "set workflow: {body}");

    // Skip the save-notes turn: agy has already exited when TurnEnded fires (the process
    // is gone), so there is no live session to type /save-session into anyway, but
    // disabling the preference removes any timing-dependent code path in enter().
    api.set_preference("save-notes", json!(false));

    // Tell fake-agy to use the write_spec scenario: it will create specs/agy-b-1-x/
    // {spec.md, tasks.md} in the worktree cwd, then emit the standard ok events.
    // The plan prompt (from the workflow's plan command) contains [key:AGY-B-1] so
    // fake-agy can derive "agy-b-1" as the spec directory name.
    std::fs::write(env.fake_dir().join("agy-scenario"), "write_spec\n")
        .expect("write agy-scenario");

    // Start the run without a user prompt so the phased workflow takes effect and the
    // task is flagged saving_mode=true.  Passing a custom prompt would override the
    // phased workflow and make saving_mode/autopilot no-ops.
    api.start_run(json!({
        "key": KEY,
        "title": "Phased Agy Test",
        "project": "signal",
        "in_checkout": false,
        "saving_mode": true,
        "autopilot": true,
    }));

    // Wait for at least one agy record (plan turn started).
    wait_agy_records(&env, 1);

    // Switch the scenario to ok for the implement turn (the plan agy has already exited
    // by the time we see its record; the daemon is now starting the implement session).
    std::fs::write(env.fake_dir().join("agy-scenario"), "ok\n")
        .expect("write agy-scenario for implement");

    // Wait for the implement session to start and its turn to end (second agy record).
    let records = env.wait_for("at least 2 agy records (plan + implement)", LONG, || {
        let r = agy_records(&env);
        if r.len() >= 2 { Ok(r) } else { Err(r.len()) }
    });

    // The second invocation is the implement session.  Its prompt should contain the
    // implement command (/orchestrate) from the workflow.
    let implement_record = &records[1];
    let implement_prompt = implement_record["prompt"].as_str().unwrap_or("");
    assert!(
        implement_prompt.contains("/orchestrate") || implement_prompt.contains("orchestrate"),
        "implement session prompt does not look like an implement command: {implement_prompt:?}",
    );

    // The task's sessions must include one with step "implement" (the second session
    // started by the handoff), confirming the phase transition happened.
    let sessions: Vec<Value> = {
        let all = env.api().sessions();
        items(&all)
            .iter()
            .filter(|s| s["task"] == KEY)
            .cloned()
            .collect()
    };
    let has_implement_step = sessions.iter().any(|s| s["step"] == "implement");
    assert!(
        has_implement_step,
        "no session with step=implement found after phase transition: {sessions:?}",
    );
}

// ── T054: failure states (FR-008, FR-010, FR-011, SC-005) ────────────────────

/// The names of a task's recorded events, oldest first.
#[cfg(feature = "e2e")]
fn event_names(env: &Env, key: &str) -> Vec<String> {
    let events = env.api().task_events(key);
    items(&events)
        .iter()
        .map(|e| e["event"]["type"].as_str().unwrap_or_default().to_string())
        .collect()
}

/// The inbox items of a task.
#[cfg(feature = "e2e")]
fn inbox_of(env: &Env, key: &str) -> Vec<Value> {
    let inbox = env.api().inbox();
    items(&inbox)
        .iter()
        .filter(|i| i["task"] == key || i["session"]["task"] == key)
        .cloned()
        .collect()
}

/// The id of the task's (first) session.
#[cfg(feature = "e2e")]
fn session_of(env: &Env, key: &str) -> String {
    let all = env.api().sessions();
    items(&all)
        .iter()
        .find(|s| s["task"] == key)
        .and_then(|s| s["id"].as_str().map(str::to_string))
        .unwrap_or_else(|| panic!("no session for {key}"))
}

/// A phased workflow on the `signal` project, which autopilot needs.
#[cfg(feature = "e2e")]
fn use_phased_workflow(env: &Env) {
    let api = env.api();
    let projects = api.projects();
    let mut settings = items(&projects)
        .iter()
        .find(|p| p["name"] == "signal")
        .expect("signal project")["settings"]
        .clone();
    settings["workflow"] = json!({
        "kind": "phased",
        "plan": "/feature {task}",
        "implement": "/orchestrate {spec_dir}",
        "review": "/review {task}",
    });
    let (st, body) = api.raw(
        reqwest::Method::PUT,
        "/api/v1/projects/signal/settings",
        Some(settings),
    );
    assert_eq!(st, 200, "set workflow: {body}");
    api.set_preference("save-notes", json!(false));
}

/// Switch what the next fake-agy run does.
#[cfg(feature = "e2e")]
fn set_scenario(env: &Env, name: &str) {
    std::fs::write(env.fake_dir().join("agy-scenario"), format!("{name}\n"))
        .expect("write agy-scenario");
}

/// Logged out: the task waits with the login hint in the Inbox and an `agent-asked`
/// event; once the user logs in, resuming carries on the same task.
#[cfg(feature = "e2e")]
#[test]
fn agy_login_needed_waits_with_a_hint_and_resumes_after_login() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);
    set_scenario(&env, "login");
    start_agy(&env, "AGY-L1", "work");
    wait_status(&env, "AGY-L1", "waiting-for-user");

    let items = env.wait_for("the login item in the Inbox", T, || {
        let i = inbox_of(&env, "AGY-L1");
        if i.is_empty() { Err(0) } else { Ok(i) }
    });
    let text = items[0]["text"].as_str().unwrap_or_default();
    assert!(
        text.contains("agy") && text.contains("login"),
        "no login hint: {items:?}"
    );
    assert!(
        event_names(&env, "AGY-L1").contains(&"agent-asked".to_string()),
        "{:?}",
        event_names(&env, "AGY-L1")
    );

    // The user logs in; the same task resumes.
    set_scenario(&env, "ok");
    let session = session_of(&env, "AGY-L1");
    env.api().reply(&session, "logged in, go on");
    env.wait_for("the resumed turn to run", T, || {
        let n = agy_records(&env).len();
        if n >= 2 { Ok(()) } else { Err(n) }
    });
    wait_status(&env, "AGY-L1", "waiting-for-user");
    assert!(
        inbox_of(&env, "AGY-L1")
            .iter()
            .all(|i| !i["text"].as_str().unwrap_or_default().contains("login")),
        "the login item stayed: {:?}",
        inbox_of(&env, "AGY-L1")
    );
}

/// Quota spent: the task pauses with a reset time, a
/// `limit-reached` event, and the autopilot does not go on with it; resuming after the
/// quota is back carries on.
#[cfg(feature = "e2e")]
#[test]
fn agy_quota_exhausted_pauses_the_task_and_resumes() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);
    use_phased_workflow(&env);
    set_scenario(&env, "quota");
    env.api().start_run(json!({
        "key": "AGY-Q1",
        "title": "AGY-Q1 title",
        "project": "signal",
        "in_checkout": false,
        "saving_mode": true,
        "autopilot": true,
    }));
    wait_status(&env, "AGY-Q1", "paused-by-limit");

    let task = env.api().task("AGY-Q1");
    // The one-hour fallback itself is checked in the daemon's unit tests.
    assert!(
        task["status"]["resume_at"]
            .as_str()
            .is_some_and(|t| !t.is_empty()),
        "no resume_at: {task}"
    );
    assert!(
        event_names(&env, "AGY-Q1").contains(&"limit-reached".to_string()),
        "{:?}",
        event_names(&env, "AGY-Q1")
    );
    // The Inbox's paused item names the agent that ran out, not Claude.
    let paused = inbox_of(&env, "AGY-Q1")
        .into_iter()
        .find(|i| i["kind"] == "paused")
        .expect("a paused item in the Inbox");
    let text = paused["text"].as_str().unwrap_or_default();
    assert!(
        text.contains("Antigravity") && !text.contains("Claude"),
        "paused text: {paused}"
    );
    // The autopilot (still "running": the pause is the task's) starts no other turn while
    // the quota is out.
    std::thread::sleep(Duration::from_millis(1500));
    assert_eq!(agy_records(&env).len(), 1, "{task}");

    set_scenario(&env, "ok");
    env.api().resume("AGY-Q1");
    wait_agy_records(&env, 2);
    wait_status(&env, "AGY-Q1", "waiting-for-user");
}

/// agy's own print timeout: the task waits with a "timed out" item, resumable.
#[cfg(feature = "e2e")]
#[test]
fn agy_timed_out_turn_waits_with_a_timed_out_item_and_resumes() {
    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    enable_agy(&env);
    set_scenario(&env, "timeout");
    start_agy(&env, "AGY-T1", "work");
    wait_status(&env, "AGY-T1", "waiting-for-user");
    let items = env.wait_for("the timed-out item", T, || {
        let i = inbox_of(&env, "AGY-T1");
        if i.is_empty() { Err(0) } else { Ok(i) }
    });
    assert!(
        items[0]["text"]
            .as_str()
            .unwrap_or_default()
            .contains("timed out"),
        "{items:?}"
    );

    set_scenario(&env, "ok");
    let session = session_of(&env, "AGY-T1");
    env.api().reply(&session, "try again");
    wait_agy_records(&env, 2);
    wait_status(&env, "AGY-T1", "waiting-for-user");
}

// ── T059: per-phase agents (FR-016) ──────────────────────────────────────────

/// On a saving-mode task whose plan phase is set to Claude and whose implement and
/// review phases are set to Antigravity, each step's session runs on its phase's agent:
/// the plan on the Claude fake, the implement and review on `fake-agy`.
#[cfg(feature = "e2e")]
#[test]
fn per_phase_agents_run_plan_on_claude_and_implement_and_review_on_agy() {
    const KEY: &str = "AGY-P-1";
    const LONG: Duration = Duration::from_secs(60);

    let env = Env::start(EnvOptions::default());
    env.register_fixtures();
    // Antigravity may run, but the default agent stays Claude.
    env.api()
        .set_preference("antigravity", json!({ "allow_unattended": true }));
    use_phased_workflow(&env);
    // The implement prompt carries the key so fake-agy can find the spec folder.
    let api = env.api();
    let projects = api.projects();
    let mut settings = items(&projects)
        .iter()
        .find(|p| p["name"] == "signal")
        .expect("signal project")["settings"]
        .clone();
    settings["workflow"]["implement"] = json!("/orchestrate {spec_dir} [key:{task}]");
    let (st, body) = api.raw(
        reqwest::Method::PUT,
        "/api/v1/projects/signal/settings",
        Some(settings),
    );
    assert_eq!(st, 200, "set workflow: {body}");

    // Plan on the Claude fake: writes the spec and one unchecked task.
    let dir = format!("specs/{}-x", KEY.to_lowercase());
    env.scenario(
        &format!("{KEY}.feature"),
        &json!({"steps": [
            {"write": {"path": format!("{dir}/spec.md"), "content": "# Spec\n"}},
            {"write": {"path": format!("{dir}/tasks.md"), "content": "- [ ] T001 First task\n"}},
            {"stop": "planned"},
        ]}),
    );
    // Implement and review on fake-agy: the first run checks the task off.
    set_scenario(&env, "check_tasks");

    let created = api.new_task(json!({
        "key": KEY,
        "title": "Per-phase agents",
        "project": "signal",
        "saving_mode": true,
        "autopilot": true,
        "phase_agents": {"plan": "claude", "implement": "antigravity", "review": "antigravity"},
    }));
    assert_eq!(created["key"], KEY, "{created}");
    assert_eq!(
        created["phase_agents"]["implement"], "antigravity",
        "the create body's phase_agents is stored: {created}"
    );
    api.start_run(json!({"key": KEY, "title": "Per-phase agents", "project": "signal"}));

    let sessions = env.wait_for("the implement and review sessions", LONG, || {
        let all = env.api().sessions();
        let mine: Vec<Value> = items(&all)
            .iter()
            .filter(|s| s["task"] == KEY)
            .cloned()
            .collect();
        let has = |step: &str| mine.iter().any(|s| s["step"] == step);
        if has("implement") && has("review") {
            Ok(mine)
        } else {
            Err(mine)
        }
    });
    let agent_of = |step: &str| {
        sessions
            .iter()
            .find(|s| s["step"] == step)
            .map(|s| s["agent"].clone())
    };
    assert_eq!(agent_of("plan"), Some(json!("claude")), "{sessions:?}");
    assert_eq!(
        agent_of("implement"),
        Some(json!("antigravity")),
        "{sessions:?}"
    );
    assert_eq!(
        agent_of("review"),
        Some(json!("antigravity")),
        "{sessions:?}"
    );

    // fake-agy ran the implement and the review turns, and no plan.
    let records = wait_agy_records(&env, 2);
    assert_eq!(records.len(), 2, "{records:?}");
    let prompt = |i: usize| records[i]["prompt"].as_str().unwrap_or("").to_string();
    assert!(prompt(0).contains("orchestrate"), "{}", prompt(0));
    assert!(prompt(1).contains("review"), "{}", prompt(1));
}
