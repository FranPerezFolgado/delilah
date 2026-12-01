//! Which agent runs a session, and how Antigravity is launched for it (spec 016).

use std::time::Duration;

use delilah_agents::antigravity::TurnLaunch;
use delilah_core::{AgentKind, Step, Task, TaskKey};
use serde::Deserialize;

use crate::api::ApiError;
use crate::state::AppState;
use crate::store_sessions::SessionRecord;

/// The preference that names the agent a task without its own uses.
pub(crate) const DEFAULT_AGENT_PREF: &str = "pref:default-agent";
/// The Antigravity preferences (`allow_unattended`, `turn_limit_minutes`, `model`, `effort`).
pub(crate) const ANTIGRAVITY_PREF: &str = "pref:antigravity";

/// The Antigravity preferences; a missing one is the default.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default)]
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
    if !AgyPrefs::load(app).await.allow_unattended {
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
}
