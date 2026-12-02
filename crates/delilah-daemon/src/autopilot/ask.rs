//! Questions asked while autopilot runs: answered with the recommended option.

use delilah_core::{Event, TaskKey};
use serde_json::{Map, Value};

use super::{is_running, is_task, pause};
use crate::state::AppState;

/// Whether an option's label is marked "(Recommended)" / "(Recomendado)" (any case).
fn is_marked(label: &str) -> bool {
    let l = label.trim().to_lowercase();
    l.ends_with("(recommended)") || l.ends_with("(recomendado)")
}

/// The labels of a question's options marked as recommended.
fn marked(question: &Value) -> impl Iterator<Item = &str> {
    question["options"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|o| o["label"].as_str())
        .filter(|l| is_marked(l))
}

/// The answers autopilot gives to an AskUserQuestion: for every question, its one
/// option marked "(Recommended)" / "(Recomendado)" (any case), by the label the agent
/// wrote. Several or no marked options in any question: `None`, autopilot cannot choose.
pub(crate) fn recommended(questions: &Value) -> Option<Map<String, Value>> {
    let mut answers = Map::new();
    for q in questions.as_array().filter(|qs| !qs.is_empty())? {
        let text = q["question"].as_str()?;
        let mut marked = marked(q);
        let label = marked.next().filter(|_| marked.next().is_none())?;
        answers.insert(text.to_string(), Value::String(label.to_string()));
    }
    Some(answers)
}

/// The text of the first question autopilot cannot choose for (none or several
/// recommended options): the reason it pauses.
fn unanswerable(questions: &Value) -> &str {
    questions
        .as_array()
        .into_iter()
        .flatten()
        .find(|q| marked(q).count() != 1)
        .or_else(|| questions.get(0))
        .and_then(|q| q["question"].as_str())
        .unwrap_or_default()
}

/// A question of the task's primary session while autopilot runs: the answers when
/// every question has a recommended option (each one goes to the history), else the
/// autopilot pauses with the first unanswerable question as the reason and `None` lets
/// it be asked. A project's owner has no autopilot: `None`.
pub(crate) async fn answer_question(
    app: &AppState,
    key: &TaskKey,
    session: &str,
    questions: &Value,
) -> Option<Map<String, Value>> {
    if !is_task(key) {
        return None;
    }
    // An agent that asks no questions (FR-021) has none to answer or to pause on: the
    // flow carries on and no card waits.
    if !crate::providers::session_capabilities(app, session)
        .await
        .questions
    {
        return Some(Map::new());
    }
    let task = app.store.get_task(key).await.ok()??;
    if !is_running(&task) {
        return None;
    }
    let primary = crate::handoff::primary_session(app, key).await?;
    if primary.id != session {
        return None;
    }
    let Some(answers) = recommended(questions) else {
        pause(app, key, unanswerable(questions)).await;
        return None;
    };
    for (question, answer) in &answers {
        let event = Event::AutopilotAnswered {
            question: question.clone(),
            answer: answer.as_str().unwrap_or_default().to_string(),
        };
        if let Err(e) = app.transition(key, event).await {
            tracing::warn!(task = %key, "cannot record the autopilot's answer: {e}");
        }
    }
    Some(answers)
}

#[cfg(test)]
mod tests {
    use delilah_core::AgentKind;
    use serde_json::json;

    use super::*;
    use crate::store_sessions::{SessionKind, SessionRecord};

    #[tokio::test]
    async fn an_agent_without_questions_never_waits_for_a_card() {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-ask-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        let app = AppState::new(crate::store::Store::in_memory().await.unwrap(), config);
        let record = SessionRecord {
            id: "s-1".into(),
            task: "PROJ-1".into(),
            kind: SessionKind::Claude,
            label: "Principal".into(),
            primary: true,
            closed: false,
            read_only: false,
            conversation: false,
            step: None,
            agent: Some(AgentKind::Antigravity),
        };
        let task = delilah_core::Task::new(TaskKey::new("PROJ-1"), "t", "project");
        app.store.create_task(&task).await.unwrap();
        app.store.create_session(&record).await.unwrap();
        // No recommended option, which would pause a Claude autopilot and show a card.
        let questions =
            json!([{ "question": "Which?", "options": [{ "label": "a" }, { "label": "b" }] }]);
        let answers = answer_question(&app, &TaskKey::new("PROJ-1"), "s-1", &questions).await;
        assert_eq!(answers, Some(Map::new()));
    }
}
