//! Antigravity (`agy`): the command line of one turn, the stream-json parser and the
//! failure classifier. One process runs per turn, resumed with `--conversation`; see
//! `turns.rs` for running it.

use std::ffi::OsString;
use std::path::PathBuf;
use std::time::Duration;

use serde_json::{Value, json};
use tokio::process::Command;

use crate::events::{AgentEvent, FailureKind};

/// Extra seconds agy's own `--print-timeout` gets over the turn limit, so Delilah's
/// deadline always fires first.
const PRINT_TIMEOUT_MARGIN: u64 = 60;

/// Deny rules passed to every run (D6): best effort, agy replaces the user's `deny`
/// list with this one.
pub const DEFAULT_DENY: &[&str] = &[
    "command(rm -rf *)",
    "command(git push *)",
    "command(sudo *)",
];

/// What one agy run needs; the prompt and, after the first turn, the conversation id
/// are set per turn.
#[derive(Debug, Clone)]
pub struct TurnLaunch {
    pub bin: PathBuf,
    pub cwd: PathBuf,
    pub conversation: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub json_schema: Option<String>,
    /// The longest a turn may run; `None` is no limit.
    pub turn_limit: Option<Duration>,
    /// Rules for `permissions.deny` in the inline `--settings`.
    pub deny: Vec<String>,
    /// The clean environment (`env::agent_env()`).
    pub env: Vec<(String, OsString)>,
    /// Appended after the flags (the fake agy in tests takes `--fake-dir` here).
    pub extra_args: Vec<String>,
    /// How long a Stop waits after SIGINT before SIGKILL.
    pub stop_grace: Duration,
}

impl TurnLaunch {
    pub fn new(bin: impl Into<PathBuf>, cwd: impl Into<PathBuf>) -> Self {
        Self {
            bin: bin.into(),
            cwd: cwd.into(),
            conversation: None,
            model: None,
            effort: None,
            json_schema: None,
            turn_limit: None,
            deny: DEFAULT_DENY.iter().map(|s| s.to_string()).collect(),
            env: Vec::new(),
            extra_args: Vec::new(),
            stop_grace: Duration::from_secs(5),
        }
    }
}

/// The command for one turn. `--sandbox` is always there and
/// `--dangerously-skip-permissions` never is (D6).
pub fn turn_command(l: &TurnLaunch, prompt: &str) -> Command {
    let mut cmd = Command::new(&l.bin);
    cmd.current_dir(&l.cwd)
        .env_clear()
        .envs(l.env.iter().map(|(k, v)| (k, v)))
        .args(["-p", prompt, "--output-format", "stream-json"]);
    if let Some(c) = &l.conversation {
        cmd.args(["--conversation", c]);
    }
    if let Some(m) = &l.model {
        cmd.args(["--model", m]);
    }
    if let Some(e) = &l.effort {
        cmd.args(["--effort", e]);
    }
    if let Some(s) = &l.json_schema {
        cmd.args(["--json-schema", s]);
    }
    let print_timeout = l
        .turn_limit
        .map_or(0, |d| d.as_secs() + PRINT_TIMEOUT_MARGIN);
    cmd.args(["--print-timeout", &print_timeout.to_string(), "--sandbox"]);
    if !l.deny.is_empty() {
        let settings = json!({ "permissions": { "deny": l.deny } });
        cmd.args(["--settings", &settings.to_string()]);
    }
    cmd.args(&l.extra_args);
    cmd
}

/// What one stdout line of agy's stream-json means. Unknown events and fields give
/// nothing; an error step inside a turn is ignored (agy reports them in turns that
/// succeed).
pub fn parse_line(line: &str) -> Vec<AgentEvent> {
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    match v["event"].as_str() {
        Some("init") => {
            let mut out = Vec::new();
            if let Some(id) = v["conversation_id"].as_str().filter(|s| !s.is_empty()) {
                out.push(AgentEvent::SessionStarted {
                    conversation: id.to_string(),
                });
            }
            out.push(AgentEvent::TurnStarted);
            out
        }
        Some("step_update") => parse_step(&v["step_update"]),
        Some("result") => {
            let r = &v["result"];
            if r["status"].as_str() == Some("SUCCESS") {
                vec![AgentEvent::TurnEnded]
            } else {
                vec![AgentEvent::TurnFailed {
                    reason: classify_failure(None, "", Some(r)),
                }]
            }
        }
        _ => Vec::new(),
    }
}

fn parse_step(s: &Value) -> Vec<AgentEvent> {
    let mut out = Vec::new();
    match s["step_type"].as_str() {
        Some("agent_response") => {
            if let Some(t) = s["text_delta"].as_str().filter(|t| !t.is_empty()) {
                out.push(AgentEvent::TextDelta(t.to_string()));
            }
        }
        Some("tool") => {
            let name = s["tool_name"]
                .as_str()
                .or_else(|| s["tool_info"]["name"].as_str())
                .unwrap_or("")
                .to_string();
            match s["state"].as_str() {
                Some("ACTIVE") => out.push(AgentEvent::ToolStarted {
                    input: s["tool_info"]["parameters"].clone(),
                    name,
                }),
                Some("DONE") => {
                    out.push(AgentEvent::ToolDone);
                    if is_edit_tool(&name) {
                        out.push(AgentEvent::CodeEdited);
                    }
                }
                _ => {}
            }
        }
        _ => {}
    }
    if let Some(total) = s["usage"]["total_tokens"].as_u64() {
        out.push(AgentEvent::Usage { tokens: total });
    }
    out
}

/// Write, replace and sed tools change files.
fn is_edit_tool(name: &str) -> bool {
    name.to_lowercase()
        .split('_')
        .any(|w| matches!(w, "write" | "replace" | "sed" | "edit"))
}

/// Why a turn failed: an interruption, a login or quota problem, agy's own print timeout,
/// a crash (no `result`), or anything else. Patterns come from the spike's observed output
/// (login) and agy's changelog (quota, see `docs/archive/spikes/2026-11-26-antigravity-headless.md`);
/// both the result's `error` and stderr are searched, since agy repeats one in the other.
pub fn classify_failure(exit: Option<i32>, stderr: &str, result: Option<&Value>) -> FailureKind {
    let error = result
        .and_then(|r| r["error"].as_str())
        .unwrap_or("")
        .to_lowercase();
    let finished = result
        .and_then(|r| r["finished_reason"].as_str())
        .unwrap_or("")
        .to_lowercase();
    let text = format!("{error}\n{}", stderr.to_lowercase());
    let has = |needles: &[&str]| needles.iter().any(|n| text.contains(n));

    if error.contains("interrupted") {
        FailureKind::Interrupted
    } else if has(&[
        "exhausted your quota",
        "prepaid balance",
        "resource_exhausted",
        "quota exceeded",
    ]) {
        FailureKind::QuotaExhausted {
            resets_at: reset_time(&text),
        }
    } else if has(&[
        "authentication required",
        "authentication failed",
        "authentication timed out",
        "not logged in",
        "not logged into",
    ]) {
        FailureKind::NeedsLogin
    } else if finished == "print_timeout" || has(&["print timeout", "deadline_exceeded"]) {
        FailureKind::TimedOut
    } else if result.is_some() {
        FailureKind::Other
    } else {
        let _ = exit;
        FailureKind::Crashed
    }
}

/// When the quota comes back, if the text carries a `quotaResetDelay` (a Go-style duration
/// such as `3600s` or `1h30m`). `text` is lowercase. Not guaranteed to be there: no real
/// sample has it, so `None` is the usual answer.
fn reset_time(text: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    let rest = &text[text.find("quotaresetdelay")? + "quotaresetdelay".len()..];
    let rest = rest.trim_start_matches(|c: char| !c.is_ascii_digit());
    let mut secs = 0.0_f64;
    let mut chars = rest.chars().peekable();
    let mut any = false;
    loop {
        let mut num = String::new();
        while let Some(&c) = chars.peek() {
            if c.is_ascii_digit() || c == '.' {
                num.push(c);
                chars.next();
            } else {
                break;
            }
        }
        let Ok(n) = num.parse::<f64>() else { break };
        let factor = match chars.next() {
            Some('h') => 3600.0,
            Some('m') => 60.0,
            Some('s') => 1.0,
            _ => break,
        };
        secs += n * factor;
        any = true;
    }
    (any && secs > 0.0 && secs < 30.0 * 86400.0)
        .then(|| chrono::Utc::now() + chrono::Duration::seconds(secs.ceil() as i64))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn fixture(name: &str) -> String {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../delilah-e2e/fixtures/agy")
            .join(name);
        std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display()))
    }

    fn parse(name: &str) -> Vec<AgentEvent> {
        fixture(name).lines().flat_map(parse_line).collect()
    }

    const ID: &str = "11111111-2222-4333-8444-555555555555";

    #[test]
    fn ok_fixture_gives_id_text_usage_and_end() {
        let ev = parse("ok.jsonl");
        assert_eq!(
            ev,
            vec![
                AgentEvent::SessionStarted {
                    conversation: ID.into()
                },
                AgentEvent::TurnStarted,
                AgentEvent::TextDelta("Hello from agy.".into()),
                AgentEvent::TextDelta("\n".into()),
                AgentEvent::Usage { tokens: 2301 },
                AgentEvent::TurnEnded,
            ]
        );
    }

    #[test]
    fn resume_fixture_ends_the_turn() {
        let ev = parse("resume.jsonl");
        assert!(matches!(
            ev.first(),
            Some(AgentEvent::SessionStarted { .. })
        ));
        assert_eq!(ev.last(), Some(&AgentEvent::TurnEnded));
    }

    #[test]
    fn run_command_is_a_tool_without_code_edit() {
        let ev = parse("run_command.jsonl");
        assert!(ev.contains(&AgentEvent::ToolStarted {
            name: "run_command".into(),
            input: json!({"CommandLine": "touch ran.txt"}),
        }));
        assert!(ev.contains(&AgentEvent::ToolDone));
        assert!(!ev.contains(&AgentEvent::CodeEdited));
    }

    #[test]
    fn write_file_is_a_code_edit() {
        let ev = parse("write_file.jsonl");
        assert!(ev.contains(&AgentEvent::ToolStarted {
            name: "write_file".into(),
            input: json!({"Path": "/work/hello.txt"}),
        }));
        let done = ev.iter().position(|e| *e == AgentEvent::ToolDone).unwrap();
        assert_eq!(ev[done + 1], AgentEvent::CodeEdited);
    }

    #[test]
    fn replace_and_sed_tools_are_edits_view_is_not() {
        assert!(is_edit_tool("replace_file_content"));
        assert!(is_edit_tool("multi_replace_file_content"));
        assert!(is_edit_tool("sed"));
        assert!(is_edit_tool("write_to_file"));
        assert!(!is_edit_tool("view_file"));
        assert!(!is_edit_tool("run_command"));
    }

    #[test]
    fn error_step_in_a_successful_turn_is_ignored() {
        let ev = parse("error_step_success.jsonl");
        assert!(
            !ev.iter()
                .any(|e| matches!(e, AgentEvent::TurnFailed { .. }))
        );
        assert!(ev.contains(&AgentEvent::TextDelta(
            "Done despite the error step.".into()
        )));
        assert_eq!(ev.last(), Some(&AgentEvent::TurnEnded));
    }

    #[test]
    fn error_results_fail_the_turn() {
        for (name, reason) in [
            (
                "quota.jsonl",
                FailureKind::QuotaExhausted { resets_at: None },
            ),
            ("login.jsonl", FailureKind::NeedsLogin),
        ] {
            let ev = parse(name);
            assert_eq!(
                ev.last(),
                Some(&AgentEvent::TurnFailed { reason }),
                "{name}"
            );
        }
    }

    #[test]
    fn unknown_and_broken_lines_give_nothing() {
        assert!(parse_line(r#"{"event":"telemetry","x":1}"#).is_empty());
        assert!(
            parse_line(r#"{"event":"step_update","step_update":{"step_type":"hologram"}}"#)
                .is_empty()
        );
        assert!(parse_line("not json").is_empty());
        assert!(parse_line("").is_empty());
    }

    #[test]
    fn classify_covers_crash_interrupt_and_other() {
        assert_eq!(
            classify_failure(Some(1), "boom", None),
            FailureKind::Crashed
        );
        let r = json!({"status":"ERROR","error":"interrupted"});
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::Interrupted
        );
        let r = json!({"status":"ERROR","error":"weird"});
        assert_eq!(classify_failure(Some(1), "", Some(&r)), FailureKind::Other);
    }

    fn result_of(name: &str) -> Value {
        let line = fixture(name)
            .lines()
            .find(|l| l.contains("\"event\":\"result\""))
            .unwrap()
            .to_string();
        serde_json::from_str::<Value>(&line).unwrap()["result"].clone()
    }

    #[test]
    fn login_fixture_needs_login() {
        let r = result_of("login.jsonl");
        let stderr = fixture("login.stderr");
        assert_eq!(
            classify_failure(Some(1), &stderr, Some(&r)),
            FailureKind::NeedsLogin
        );
        // The result alone, or the stderr alone, is enough.
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::NeedsLogin
        );
        assert_eq!(
            classify_failure(Some(1), &stderr, None),
            FailureKind::NeedsLogin
        );
    }

    #[test]
    fn quota_fixture_is_exhausted_with_no_reset_time() {
        let r = result_of("quota.jsonl");
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::QuotaExhausted { resets_at: None }
        );
        let r = json!({"status":"ERROR","error":"Your organization's prepaid balance is insufficient."});
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::QuotaExhausted { resets_at: None }
        );
    }

    #[test]
    fn quota_with_a_reset_delay_gives_the_reset_time() {
        let r = result_of("quota.jsonl");
        let stderr = r#"error: You have exhausted your quota on this model.
AGY_ERROR: {"status":"RESOURCE_EXHAUSTED","quotaResetDelay":"1h30m"}"#;
        let before = chrono::Utc::now();
        let FailureKind::QuotaExhausted {
            resets_at: Some(at),
        } = classify_failure(Some(1), stderr, Some(&r))
        else {
            panic!("no reset time");
        };
        let wait = (at - before).num_seconds();
        assert!((5399..=5405).contains(&wait), "{wait}");

        let stderr = r#"{"status":"RESOURCE_EXHAUSTED","quotaResetDelay":"3600.5s"}"#;
        assert!(matches!(
            classify_failure(Some(1), stderr, None),
            FailureKind::QuotaExhausted { resets_at: Some(_) }
        ));
    }

    #[test]
    fn print_timeout_is_a_timeout_not_a_login() {
        let r = json!({"status":"ERROR","error":"print timeout after 15s with the turn still in progress; the response is partial","finished_reason":"print_timeout"});
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::TimedOut
        );
        let r = json!({"status":"ERROR","error":"x","finished_reason":"print_timeout"});
        assert_eq!(
            classify_failure(Some(1), "", Some(&r)),
            FailureKind::TimedOut
        );
    }

    #[test]
    fn interrupted_wins_and_plain_crashes_stay_crashes() {
        let r = json!({"status":"ERROR","error":"interrupted"});
        assert_eq!(
            classify_failure(Some(1), "error: interrupted", Some(&r)),
            FailureKind::Interrupted
        );
        assert_eq!(
            classify_failure(Some(1), "segfault", None),
            FailureKind::Crashed
        );
    }

    fn launch() -> TurnLaunch {
        let mut l = TurnLaunch::new("/bin/agy", "/work/tree");
        l.env = vec![("PATH".into(), "/usr/bin".into())];
        l
    }

    fn args(l: &TurnLaunch, prompt: &str) -> Vec<String> {
        let cmd = turn_command(l, prompt);
        cmd.as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect()
    }

    fn value_of<'a>(a: &'a [String], flag: &str) -> Option<&'a str> {
        a.iter().position(|x| x == flag).map(|i| a[i + 1].as_str())
    }

    #[test]
    fn minimal_command_line() {
        let a = args(&launch(), "do it");
        assert_eq!(value_of(&a, "-p"), Some("do it"));
        assert_eq!(value_of(&a, "--output-format"), Some("stream-json"));
        assert_eq!(value_of(&a, "--print-timeout"), Some("0"));
        assert!(a.contains(&"--sandbox".to_string()));
        assert!(!a.iter().any(|x| x == "--dangerously-skip-permissions"));
        for flag in ["--conversation", "--model", "--effort", "--json-schema"] {
            assert!(!a.contains(&flag.to_string()), "{flag}");
        }
    }

    #[test]
    fn full_command_line() {
        let mut l = launch();
        l.conversation = Some("abc".into());
        l.model = Some("gemini".into());
        l.effort = Some("high".into());
        l.json_schema = Some("{}".into());
        l.turn_limit = Some(Duration::from_secs(120 * 60));
        let a = args(&l, "x");
        assert_eq!(value_of(&a, "--conversation"), Some("abc"));
        assert_eq!(value_of(&a, "--model"), Some("gemini"));
        assert_eq!(value_of(&a, "--effort"), Some("high"));
        assert_eq!(value_of(&a, "--json-schema"), Some("{}"));
        assert_eq!(value_of(&a, "--print-timeout"), Some("7260"));
        assert!(a.contains(&"--sandbox".to_string()));
    }

    #[test]
    fn settings_carry_the_deny_rules_and_nothing_else() {
        let a = args(&launch(), "x");
        let s: Value = serde_json::from_str(value_of(&a, "--settings").unwrap()).unwrap();
        let deny = s["permissions"]["deny"].as_array().unwrap();
        assert_eq!(deny.len(), DEFAULT_DENY.len());
        assert_eq!(s.as_object().unwrap().len(), 1);
        assert_eq!(s["permissions"].as_object().unwrap().len(), 1);
        let mut l = launch();
        l.deny.clear();
        assert!(value_of(&args(&l, "x"), "--settings").is_none());
    }

    #[test]
    fn cwd_and_clean_env() {
        let cmd = turn_command(&launch(), "x");
        let std = cmd.as_std();
        assert_eq!(std.get_current_dir(), Some(Path::new("/work/tree")));
        let envs: Vec<_> = std.get_envs().collect();
        assert_eq!(envs.len(), 1);
        assert_eq!(envs[0].0, "PATH");
    }
}
