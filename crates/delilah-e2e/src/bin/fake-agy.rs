//! Fake Antigravity CLI (`agy`): replays a scenario as stream-json on stdout and records
//! argv, cwd and env into `<fake-dir>/records/agy-<n>.json`. Never touches the network
//! or the user's config.
//!
//! The scenario is the first `[scenario:NAME]` in the prompt (`-p`), else the text in
//! `<fake-dir>/agy-scenario`, else `ok`. Scenarios: `ok`, `tools`, `login`, `quota`,
//! `crash` (exits without a `result`), `timeout` (agy's own print timeout) and `hang`
//! (never ends). `login` and `quota` replay the observed (or constructed) fixtures.
//!
//! Phase-testing scenarios (for saving-mode/autopilot e2e tests):
//!   `write_spec` — writes `specs/<key>-x/{spec.md,tasks.md}` (one unchecked task) into
//!                  the cwd, then emits `ok` events. Reads `[key:XXX]` from the prompt.
//!   `check_tasks` — rewrites `specs/<key>-x/tasks.md` with all tasks checked, then
//!                   emits `ok` events. Reads `[key:XXX]` from the prompt.

use std::io::Write;
use std::path::Path;
use std::process::exit;
use std::time::Duration;

use serde_json::{Value, json};

const OK: &str = include_str!("../../fixtures/agy/ok.jsonl");
const RESUME: &str = include_str!("../../fixtures/agy/resume.jsonl");
const WRITE_FILE: &str = include_str!("../../fixtures/agy/write_file.jsonl");
const RUN_COMMAND: &str = include_str!("../../fixtures/agy/run_command.jsonl");
const LOGIN: &str = include_str!("../../fixtures/agy/login.jsonl");
const LOGIN_STDERR: &str = include_str!("../../fixtures/agy/login.stderr");
const QUOTA: &str = include_str!("../../fixtures/agy/quota.jsonl");

fn die(msg: &str) -> ! {
    eprintln!("fake-agy: {msg}");
    exit(2);
}

fn main() {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let mut fake_dir: Option<String> = None;
    let mut prompt: Option<String> = None;
    let mut conversation: Option<String> = None;
    let mut it = argv.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--fake-dir" => fake_dir = it.next().cloned(),
            "-p" | "--print" => prompt = it.next().cloned(),
            "--conversation" => conversation = it.next().cloned(),
            _ => {}
        }
    }
    let Some(fake_dir) = fake_dir else {
        die("--fake-dir is required");
    };
    let fake_dir = Path::new(&fake_dir);
    let scenario = pick_scenario(fake_dir, prompt.as_deref());
    record(fake_dir, &argv, &scenario, prompt.as_deref());

    let mut out = std::io::stdout();
    let mut emit = |text: &str| {
        let _ = out.write_all(text.as_bytes());
        let _ = out.flush();
    };
    match scenario.as_str() {
        "ok" => emit(if conversation.is_some() { RESUME } else { OK }),
        "tools" => {
            // write_file turn, then the run_command steps before its result.
            let mut text = WRITE_FILE
                .lines()
                .filter(|l| !is_event(l, "result"))
                .collect::<Vec<_>>()
                .join("\n");
            text.push('\n');
            for l in RUN_COMMAND.lines() {
                if !is_event(l, "init") && !is_event(l, "result") && !l.contains("user_input") {
                    text.push_str(l);
                    text.push('\n');
                }
            }
            let result = WRITE_FILE.lines().find(|l| is_event(l, "result"));
            text.push_str(result.unwrap_or_default());
            text.push('\n');
            emit(&text);
        }
        "login" => {
            emit(LOGIN);
            eprint!("{LOGIN_STDERR}");
            exit(1);
        }
        "quota" => {
            emit(QUOTA);
            eprintln!("error: You have exhausted your quota on this model.");
            exit(1);
        }
        "timeout" => {
            emit(OK.lines().next().unwrap_or_default());
            emit("\n");
            emit(
                r#"{"event":"result","result":{"conversation_id":"11111111-2222-4333-8444-555555555555","status":"ERROR","response":"","error":"print timeout after 15s with the turn still in progress; the response is partial","finished_reason":"print_timeout"}}"#,
            );
            emit("\n");
            exit(1);
        }
        "crash" => {
            emit(OK.lines().next().unwrap_or_default());
            emit("\n");
            exit(1);
        }
        "hang" => {
            emit(OK.lines().next().unwrap_or_default());
            emit("\n");
            loop {
                std::thread::sleep(Duration::from_secs(3600));
            }
        }
        "write_spec" => {
            // Write spec files for a saving-mode plan turn so the phase boundary fires.
            let key = pick_key(prompt.as_deref());
            let spec_dir = format!("specs/{}-x", key.to_lowercase());
            let _ = std::fs::create_dir_all(&spec_dir);
            let _ = std::fs::write(format!("{spec_dir}/spec.md"), format!("# Spec for {key}\n"));
            let _ = std::fs::write(format!("{spec_dir}/tasks.md"), "- [ ] T001 First task\n");
            emit(OK);
        }
        "check_tasks" => {
            // Check all tasks in tasks.md so the implement→review boundary fires.
            let key = pick_key(prompt.as_deref());
            let spec_dir = format!("specs/{}-x", key.to_lowercase());
            let _ = std::fs::write(format!("{spec_dir}/tasks.md"), "- [x] T001 First task\n");
            emit(OK);
        }
        other => die(&format!("unknown scenario {other:?}")),
    }
}

fn is_event(line: &str, name: &str) -> bool {
    serde_json::from_str::<Value>(line)
        .map(|v| v["event"] == name)
        .unwrap_or(false)
}

/// Extracts `[key:XXX]` from the prompt, defaulting to `"task"`.
fn pick_key(prompt: Option<&str>) -> String {
    prompt
        .and_then(|p| p.split("[key:").nth(1))
        .and_then(|rest| rest.split(']').next())
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty())
        .unwrap_or_else(|| "task".into())
}

fn pick_scenario(fake_dir: &Path, prompt: Option<&str>) -> String {
    if let Some(p) = prompt
        && let Some(rest) = p.split("[scenario:").nth(1)
        && let Some(name) = rest.split(']').next()
    {
        return name.trim().to_string();
    }
    std::fs::read_to_string(fake_dir.join("agy-scenario"))
        .map(|s| s.trim().to_string())
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "ok".into())
}

fn record(fake_dir: &Path, argv: &[String], scenario: &str, prompt: Option<&str>) {
    let dir = fake_dir.join("records");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let cwd = std::env::current_dir()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    let env: std::collections::BTreeMap<String, String> = std::env::vars().collect();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let body = json!({
        "args": argv,
        "cwd": cwd,
        "env": env,
        "scenario": scenario,
        "prompt": prompt,
    });
    let _ = std::fs::write(
        dir.join(format!("agy-{stamp}-{}.json", std::process::id())),
        serde_json::to_string_pretty(&body).unwrap_or_default(),
    );
}
