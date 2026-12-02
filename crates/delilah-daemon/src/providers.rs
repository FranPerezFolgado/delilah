//! Which agent runs a session, and how Antigravity is launched for it (spec 016).

use std::sync::Arc;
use std::time::Duration;

use delilah_agents::antigravity::TurnLaunch;
use delilah_core::{AgentKind, Step, Task, TaskKey};
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::state::AppState;
use crate::store_sessions::SessionRecord;

/// A detected agent: its kind, whether its CLI is available, and what `--version` said
/// (or why it was not found).
#[derive(Debug, Clone, Serialize)]
pub(crate) struct AgentStatus {
    pub agent: AgentKind,
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// Runs `<bin> --version` with a 2 s timeout and parses the first non-empty line.
/// Returns `(available, version?, reason?)`.
async fn probe_version(bin: &std::path::Path) -> (bool, Option<String>, Option<String>) {
    let mut cmd = tokio::process::Command::new(bin);
    cmd.arg("--version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .env_clear()
        .envs(delilah_agents::env::agent_env())
        .kill_on_drop(true);
    match tokio::time::timeout(Duration::from_secs(2), cmd.output()).await {
        Ok(Ok(out)) if out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout);
            let version = text
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(str::to_string);
            (true, version, None)
        }
        Ok(Ok(out)) => {
            let stderr = String::from_utf8_lossy(&out.stderr);
            let msg = stderr
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .unwrap_or("non-zero exit")
                .to_string();
            (false, None, Some(msg))
        }
        Ok(Err(e)) => (false, None, Some(format!("cannot run: {e}"))),
        Err(_) => (false, None, Some("timed out".to_string())),
    }
}

/// Detects which agents are available. Claude is considered always present (the daemon
/// requires it); Antigravity is probed with `<agy_bin> --version`. Results are cached
/// in `app.agents`; call this at startup and when `?refresh=1` is requested.
pub(crate) async fn detect(app: &AppState) -> Arc<Vec<AgentStatus>> {
    // Claude: always available (the daemon only runs with it).
    let claude = AgentStatus {
        agent: AgentKind::Claude,
        available: true,
        version: None,
        reason: None,
    };

    let agy = if agy_available(&app.config.agy_bin) {
        let (available, version, reason) = probe_version(&app.config.agy_bin).await;
        AgentStatus {
            agent: AgentKind::Antigravity,
            available,
            version,
            reason,
        }
    } else {
        AgentStatus {
            agent: AgentKind::Antigravity,
            available: false,
            version: None,
            reason: Some(format!(
                "not found ({}): install it or set DELILAH_AGY_BIN",
                app.config.agy_bin.display()
            )),
        }
    };

    let statuses = Arc::new(vec![claude, agy]);
    app.store_agents(Arc::clone(&statuses));
    statuses
}

/// Checks that `agent` can be used right now: 409 `antigravity_not_allowed` when the
/// opt-in is off (FR-024); 409 `agent_unavailable` when the CLI is not found. Claude
/// is always allowed. `None` means Claude (the default).
pub(crate) async fn check_agent(app: &AppState, agent: Option<AgentKind>) -> Result<(), ApiError> {
    let Some(AgentKind::Antigravity) = agent else {
        return Ok(());
    };
    if !AgyPrefs::load(app).await.allow_unattended {
        return Err(ApiError::conflict_reason(
            "Antigravity runs without asking for permission: allow it in Settings before using it",
            "antigravity_not_allowed",
        ));
    }
    if !agy_available(&app.config.agy_bin) {
        return Err(ApiError::conflict_reason(
            format!(
                "the Antigravity CLI was not found ({}): install it or set DELILAH_AGY_BIN",
                app.config.agy_bin.display()
            ),
            "agent_unavailable",
        ));
    }
    Ok(())
}

/// The agent a new task will run: the given one, else the default-agent preference
/// (an unknown value is ignored), else `None` (Claude).
pub(crate) async fn effective_agent(app: &AppState, agent: Option<AgentKind>) -> Option<AgentKind> {
    match agent {
        Some(a) => Some(a),
        None => app
            .store
            .setting::<AgentKind>(DEFAULT_AGENT_PREF)
            .await
            .ok()
            .flatten(),
    }
}

/// [`check_agent`] for every agent a per-phase selection names.
pub(crate) async fn check_phase_agents(
    app: &AppState,
    phase_agents: Option<&delilah_core::PhaseAgents>,
) -> Result<(), ApiError> {
    let Some(p) = phase_agents else {
        return Ok(());
    };
    for agent in [p.plan, p.implement, p.review] {
        check_agent(app, agent).await?;
    }
    Ok(())
}

/// Checks the CLI of the agent a task is switched to: Antigravity as [`check_agent`]
/// does; Claude must also be installed (409 `agent_unavailable`).
pub(crate) async fn check_switch_target(app: &AppState, agent: AgentKind) -> Result<(), ApiError> {
    if agent == AgentKind::Claude {
        let program = app
            .config
            .agent_program
            .as_deref()
            .unwrap_or(&app.config.claude_bin);
        if !agy_available(program) {
            return Err(ApiError::conflict_reason(
                format!(
                    "the Claude CLI was not found ({}): install it or set DELILAH_CLAUDE_BIN",
                    program.display()
                ),
                "agent_unavailable",
            ));
        }
        return Ok(());
    }
    check_agent(app, Some(agent)).await
}

/// A model or effort name goes to the agent's command line: it must not look like a
/// flag or carry whitespace and control characters (400).
pub(crate) fn validate_arg(what: &str, value: &str) -> Result<(), ApiError> {
    let v = value.trim();
    if v.starts_with('-') || v.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(ApiError::bad_request(format!(
            "`{what}` must not start with \"-\" or contain spaces or control characters"
        )));
    }
    Ok(())
}

/// `GET /api/v1/agents[?refresh=1]`: the availability of each agent. With `refresh=1`
/// re-runs the probe; otherwise the last cached result is returned (or a fresh probe if
/// this is the first call).
pub(crate) async fn list_agents(
    axum::extract::State(app): axum::extract::State<AppState>,
    axum::extract::Query(q): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> axum::Json<Arc<Vec<AgentStatus>>> {
    let refresh = q.get("refresh").is_some_and(|v| v == "1");
    let cached = app.cached_agents();
    if refresh || cached.is_none() {
        return axum::Json(detect(&app).await);
    }
    axum::Json(cached.unwrap())
}

/// The preference that names the agent a task without its own uses.
pub(crate) const DEFAULT_AGENT_PREF: &str = "pref:default-agent";
/// The Antigravity preferences (`allow_unattended`, `turn_limit_minutes`, `model`, `effort`).
pub(crate) const ANTIGRAVITY_PREF: &str = "pref:antigravity";

/// The Antigravity preferences; a missing one is the default.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub(crate) struct AgyPrefs {
    /// Antigravity runs unattended (research D6): sessions are refused while it is off.
    pub allow_unattended: bool,
    /// 0 is no limit.
    pub turn_limit_minutes: u32,
    pub model: Option<String>,
    pub effort: Option<String>,
}

impl Default for AgyPrefs {
    fn default() -> Self {
        Self {
            allow_unattended: false,
            turn_limit_minutes: 120,
            model: None,
            effort: None,
        }
    }
}

impl AgyPrefs {
    pub(crate) async fn load(app: &AppState) -> Self {
        // An unreadable preference is the default, which is the cautious one.
        app.store
            .setting::<Self>(ANTIGRAVITY_PREF)
            .await
            .ok()
            .flatten()
            .unwrap_or_default()
    }
}

/// The agent for `step` of `task`: the phase's, then the task's, then the default-agent
/// preference, then Claude. `default` is the preference already read.
pub(crate) fn resolve(task: &Task, step: Option<Step>, default: Option<AgentKind>) -> AgentKind {
    let phase = step
        .zip(task.phase_agents)
        .and_then(|(step, agents)| match step {
            Step::Plan => agents.plan,
            Step::Implement => agents.implement,
            Step::Review => agents.review,
        });
    phase.or(task.agent).or(default).unwrap_or_default()
}

/// [`resolve`], reading the default-agent preference (an unknown value is ignored).
pub(crate) async fn agent_for(app: &AppState, task: &Task, step: Option<Step>) -> AgentKind {
    let pref: Option<AgentKind> = if task.agent.is_some() {
        None
    } else {
        app.store
            .setting::<AgentKind>(DEFAULT_AGENT_PREF)
            .await
            .ok()
            .flatten()
    };
    resolve(task, step, pref)
}

/// What an Antigravity session needs to run its turns: the worktree, the model and effort
/// (the task's `agent_model`, else the preference), the turn limit, the clean env, the
/// conversation to resume, and the deny rules and sandbox that `turn_command` adds.
pub(crate) async fn agy_launch(
    app: &AppState,
    session: &SessionRecord,
) -> Result<TurnLaunch, ApiError> {
    let prefs = AgyPrefs::load(app).await;
    let ws = crate::owners::workspace(app, &session.task).await?;
    let task = match crate::store_sessions::project_of(&session.task) {
        Some(_) => None,
        None => app.store.get_task(&TaskKey::new(&session.task)).await?,
    };
    let mut launch = TurnLaunch::new(app.config.agy_bin.clone(), ws.path);
    launch.model = task
        .as_ref()
        .and_then(|t| t.agent_model.clone())
        .filter(|m| !m.trim().is_empty())
        .or_else(|| prefs.model.clone().filter(|m| !m.trim().is_empty()));
    launch.effort = prefs.effort.clone().filter(|e| !e.trim().is_empty());
    launch.turn_limit = (prefs.turn_limit_minutes > 0)
        .then(|| Duration::from_secs(60 * u64::from(prefs.turn_limit_minutes)));
    launch.env = delilah_agents::env::agent_env();
    launch.conversation = crate::agent_events::saved_conversation(app, &session.id).await;
    Ok(launch)
}

/// What the session's agent can do (a session with no stored agent is Claude's).
pub(crate) async fn session_capabilities(
    app: &AppState,
    session: &str,
) -> delilah_agents::events::Capabilities {
    let agent = match app.store.session(session).await {
        Ok(Some(record)) => record.agent.unwrap_or_default(),
        _ => AgentKind::Claude,
    };
    delilah_agents::provider::capabilities(agent)
}

/// Whether the Antigravity CLI can be run: a path that is a file, or a name found on PATH.
pub(crate) fn agy_available(bin: &std::path::Path) -> bool {
    if bin.components().count() > 1 || bin.is_absolute() {
        return bin.is_file();
    }
    std::env::var_os("PATH")
        .is_some_and(|path| std::env::split_paths(&path).any(|dir| dir.join(bin).is_file()))
}

/// The launch of an Antigravity session, or why it can't start: the unattended opt-in
/// (research D6) is off, or the CLI is not installed.
pub(crate) async fn checked_agy_launch(
    app: &AppState,
    session: &SessionRecord,
) -> Result<TurnLaunch, ApiError> {
    let prefs = AgyPrefs::load(app).await;
    if !prefs.allow_unattended {
        return Err(ApiError::unprocessable(
            "Antigravity runs without asking for permission: allow it in Settings before using it",
        ));
    }
    if !agy_available(&app.config.agy_bin) {
        return Err(ApiError::unprocessable(format!(
            "the Antigravity CLI was not found ({}): install it or set DELILAH_AGY_BIN",
            app.config.agy_bin.display()
        )));
    }
    // The values reach the CLI's arguments: whatever was stored without the API's
    // checks (a run, an old preference) is refused here too.
    validate_arg("model", prefs.model.as_deref().unwrap_or(""))?;
    validate_arg("effort", prefs.effort.as_deref().unwrap_or(""))?;
    if let Ok(Some(task)) = app.store.get_task(&TaskKey::new(&session.task)).await {
        validate_arg("agent_model", task.agent_model.as_deref().unwrap_or(""))?;
    }
    agy_launch(app, session).await
}

#[cfg(test)]
mod tests {
    use delilah_core::PhaseAgents;

    use super::*;
    use crate::config::Config;
    use crate::store::Store;

    fn task() -> Task {
        Task::new(TaskKey::new("PROJ-1"), "t", "project")
    }

    const AGY: AgentKind = AgentKind::Antigravity;
    const CLAUDE: AgentKind = AgentKind::Claude;

    #[test]
    fn without_anything_set_the_agent_is_claude() {
        assert_eq!(resolve(&task(), None, None), CLAUDE);
        assert_eq!(resolve(&task(), Some(Step::Plan), None), CLAUDE);
    }

    #[test]
    fn the_default_agent_preference_is_used_when_the_task_has_none() {
        assert_eq!(resolve(&task(), None, Some(AGY)), AGY);
    }

    #[test]
    fn the_tasks_agent_beats_the_preference() {
        let mut t = task();
        t.agent = Some(CLAUDE);
        assert_eq!(resolve(&t, None, Some(AGY)), CLAUDE);
        t.agent = Some(AGY);
        assert_eq!(resolve(&t, Some(Step::Review), Some(CLAUDE)), AGY);
    }

    #[test]
    fn a_phase_beats_the_task_and_other_phases_fall_back() {
        let mut t = task();
        t.agent = Some(CLAUDE);
        t.phase_agents = Some(PhaseAgents {
            implement: Some(AGY),
            ..PhaseAgents::default()
        });
        assert_eq!(resolve(&t, Some(Step::Implement), None), AGY);
        assert_eq!(resolve(&t, Some(Step::Plan), Some(AGY)), CLAUDE);
        // A session outside the chain has no phase.
        assert_eq!(resolve(&t, None, None), CLAUDE);
    }

    async fn app() -> AppState {
        let config = Config {
            home: std::env::temp_dir().join(format!("delilah-prov-{}", uuid::Uuid::new_v4())),
            agy_bin: "/opt/agy".into(),
            ..Config::test_defaults()
        };
        AppState::new(Store::in_memory().await.unwrap(), config)
    }

    #[tokio::test]
    async fn agent_for_reads_the_preference_and_ignores_a_bad_one() {
        let app = app().await;
        assert_eq!(agent_for(&app, &task(), None).await, CLAUDE);
        app.store
            .set_setting(DEFAULT_AGENT_PREF, &"antigravity")
            .await
            .unwrap();
        assert_eq!(agent_for(&app, &task(), None).await, AGY);
        let mut t = task();
        t.agent = Some(CLAUDE);
        assert_eq!(agent_for(&app, &t, None).await, CLAUDE);
        app.store
            .set_setting(DEFAULT_AGENT_PREF, &"codex")
            .await
            .unwrap();
        assert_eq!(agent_for(&app, &task(), None).await, CLAUDE);
    }

    /// A task with a workspace folder, and a session for it.
    async fn with_session(app: &AppState, agent_model: Option<&str>) -> SessionRecord {
        let dir = std::env::temp_dir().join(format!("delilah-prov-ws-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut t = task();
        t.agent = Some(AGY);
        t.agent_model = agent_model.map(str::to_string);
        app.store.create_task(&t).await.unwrap();
        app.store
            .save_workspace(
                &t.key,
                &dir,
                &delilah_git::Workspace {
                    path: dir.clone(),
                    branch: "b".into(),
                    kind: delilah_core::ProjectKind::Repo,
                    submodules: vec![],
                },
            )
            .await
            .unwrap();
        let record = SessionRecord {
            id: "s-1".into(),
            task: "PROJ-1".into(),
            kind: crate::store_sessions::SessionKind::Claude,
            label: "Principal".into(),
            primary: true,
            closed: false,
            read_only: false,
            conversation: false,
            step: None,
            agent: Some(AGY),
        };
        app.store.create_session(&record).await.unwrap();
        record
    }

    #[tokio::test]
    async fn the_launch_takes_model_effort_limit_env_and_the_saved_conversation() {
        let app = app().await;
        let session = with_session(&app, Some("task-model")).await;
        app.store
            .set_setting(
                ANTIGRAVITY_PREF,
                &serde_json::json!({ "allow_unattended": true, "turn_limit_minutes": 30, "model": "pref-model", "effort": "high" }),
            )
            .await
            .unwrap();
        crate::agent_events::save_conversation(&app, "s-1", "conv-9").await;
        let l = agy_launch(&app, &session).await.ok().unwrap();
        assert_eq!(l.bin, std::path::PathBuf::from("/opt/agy"));
        assert_eq!(l.model.as_deref(), Some("task-model"));
        assert_eq!(l.effort.as_deref(), Some("high"));
        assert_eq!(l.turn_limit, Some(Duration::from_secs(30 * 60)));
        assert_eq!(l.conversation.as_deref(), Some("conv-9"));
        assert!(l.cwd.is_dir());
        assert!(!l.deny.is_empty());
        // The clean env: nothing the agent should not see.
        assert!(l.env.iter().all(|(k, _)| k != "ANTHROPIC_API_KEY"));
    }

    #[tokio::test]
    async fn the_launch_falls_back_to_the_preference_model_and_defaults() {
        let app = app().await;
        let session = with_session(&app, None).await;
        let l = agy_launch(&app, &session).await.ok().unwrap();
        assert_eq!(l.model, None);
        assert_eq!(l.turn_limit, Some(Duration::from_secs(120 * 60)));
        assert_eq!(l.conversation, None);
        assert!(!AgyPrefs::load(&app).await.allow_unattended);

        app.store
            .set_setting(
                ANTIGRAVITY_PREF,
                &serde_json::json!({ "model": "pref-model", "turn_limit_minutes": 0 }),
            )
            .await
            .unwrap();
        let l = agy_launch(&app, &session).await.ok().unwrap();
        assert_eq!(l.model.as_deref(), Some("pref-model"));
        assert_eq!(l.turn_limit, None);
    }

    #[tokio::test]
    async fn a_checked_launch_needs_the_opt_in_and_the_cli() {
        let app = app().await;
        let session = with_session(&app, None).await;
        let refused = checked_agy_launch(&app, &session).await.err().unwrap();
        assert!(
            refused.message().contains("Settings"),
            "{}",
            refused.message()
        );
        app.store
            .set_setting(
                ANTIGRAVITY_PREF,
                &serde_json::json!({ "allow_unattended": true }),
            )
            .await
            .unwrap();
        // /opt/agy does not exist.
        let refused = checked_agy_launch(&app, &session).await.err().unwrap();
        assert!(
            refused.message().contains("not found"),
            "{}",
            refused.message()
        );
    }

    #[test]
    fn agy_available_checks_a_path_or_the_path_variable() {
        assert!(agy_available(std::path::Path::new("/bin/sh")));
        assert!(!agy_available(std::path::Path::new("/opt/no-such-agy")));
        assert!(!agy_available(std::path::Path::new(
            "no-such-agy-binary-xyz"
        )));
    }

    async fn app_with_agy(agy_bin: &str) -> AppState {
        let config = Config {
            home: std::env::temp_dir().join(format!("delilah-prov-{}", uuid::Uuid::new_v4())),
            agy_bin: agy_bin.into(),
            ..Config::test_defaults()
        };
        AppState::new(Store::in_memory().await.unwrap(), config)
    }

    #[tokio::test]
    async fn detect_reports_claude_always_available_and_agy_when_found() {
        // Claude is always present; a missing agy_bin is reported unavailable.
        let app = app_with_agy("/opt/no-such-agy-xyz").await;
        let statuses = detect(&app).await;
        assert_eq!(statuses.len(), 2);
        assert_eq!(statuses[0].agent, CLAUDE);
        assert!(statuses[0].available, "Claude should be available");
        assert_eq!(statuses[1].agent, AGY);
        assert!(!statuses[1].available, "Missing agy bin is unavailable");
        assert!(statuses[1].reason.is_some());
        // The result is cached.
        let cached = app.cached_agents().expect("cached after detect");
        assert_eq!(cached.len(), 2);
    }

    #[tokio::test]
    async fn detect_probes_a_real_binary() {
        // `/bin/sh --version` exits successfully on macOS.
        let app = app_with_agy("/bin/sh").await;
        let statuses = detect(&app).await;
        assert_eq!(statuses[1].agent, AGY);
        // sh --version exits 0, so it's "available" from the probe's perspective.
        assert!(statuses[1].available);
    }

    async fn api_call(app: &AppState, uri: &str) -> (axum::http::StatusCode, serde_json::Value) {
        use axum::body::Body;
        use axum::http::Request;
        use http_body_util::BodyExt;
        use tower::ServiceExt;
        let res = crate::api::router(app.clone())
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(uri)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null),
        )
    }

    #[tokio::test]
    async fn get_agents_returns_all_agents_and_refresh_re_probes() {
        let app = app_with_agy("/opt/no-such-agy-xyz").await;
        // No cache yet: the first call runs the probe.
        let (code, body) = api_call(&app, "/api/v1/agents").await;
        assert_eq!(code, axum::http::StatusCode::OK);
        let arr = body.as_array().expect("array");
        assert_eq!(arr.len(), 2);
        assert_eq!(arr[0]["agent"], "claude");
        assert!(arr[0]["available"].as_bool().unwrap());
        assert_eq!(arr[1]["agent"], "antigravity");
        // Cached path.
        let (code2, body2) = api_call(&app, "/api/v1/agents").await;
        assert_eq!(code2, axum::http::StatusCode::OK);
        assert_eq!(body2.as_array().unwrap().len(), 2);
        // Refresh forces a new probe.
        let (code3, body3) = api_call(&app, "/api/v1/agents?refresh=1").await;
        assert_eq!(code3, axum::http::StatusCode::OK);
        assert_eq!(body3.as_array().unwrap().len(), 2);
    }

    #[test]
    fn model_and_effort_names_cannot_look_like_flags() {
        assert!(validate_arg("model", "").is_ok());
        assert!(validate_arg("model", "gemini-3-flash").is_ok());
        for bad in ["-x", "--yolo", " --yolo", "a b", "a\nb"] {
            let e = validate_arg("model", bad).unwrap_err();
            assert_eq!(e.status, axum::http::StatusCode::BAD_REQUEST, "{bad}");
        }
    }
}
