//! The paged history of a task for the phone: `task_events`, newest first, one short line each.
//! Mounted by `api.rs`.

use axum::Json;
use axum::extract::{Path, Query, State};
use delilah_core::TaskKey;
use serde::{Deserialize, Serialize};
use sqlx::Row;

use crate::api::ApiError;
use crate::store::{Store, StoreError};

const DEFAULT_LIMIT: i64 = 50;
const MAX_LIMIT: i64 = 100;
const SUMMARY_MAX: usize = 200;

#[derive(Debug, Deserialize)]
pub struct HistoryQuery {
    /// Events older than this id.
    pub before: Option<i64>,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct HistoryEvent {
    pub id: i64,
    pub at: String,
    pub kind: String,
    pub summary: String,
}

#[derive(Debug, Serialize)]
pub struct HistoryPage {
    pub events: Vec<HistoryEvent>,
    /// The `before` of the next page; null at the end.
    pub next: Option<i64>,
}

/// A short line for an event: its kind and the first of its short text fields.
fn summarize(kind: &str, event: &serde_json::Value) -> String {
    let detail = ["phase", "reason", "repo", "mode", "label", "step"]
        .iter()
        .find_map(|k| event.get(k).and_then(|v| v.as_str()));
    let mut s = match detail {
        Some(d) => format!("{kind}: {d}"),
        None => kind.to_string(),
    };
    if s.chars().count() > SUMMARY_MAX {
        s = s.chars().take(SUMMARY_MAX).collect::<String>() + "…";
    }
    s
}

/// `GET /api/v1/tasks/{key}/history?before=<id>&limit=<n>`
pub async fn history(
    State(store): State<Store>,
    Path(key): Path<String>,
    Query(q): Query<HistoryQuery>,
) -> Result<Json<HistoryPage>, ApiError> {
    let key = TaskKey::new(key);
    if store.get_task(&key).await?.is_none() {
        return Err(StoreError::NotFound(key).into());
    }
    let limit = q.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let before = q.before.unwrap_or(i64::MAX);
    let rows = sqlx::query(
        "SELECT id, at, event FROM task_events WHERE task_key = ? AND id < ? ORDER BY id DESC LIMIT ?",
    )
    .bind(key.as_str())
    .bind(before)
    .bind(limit + 1)
    .fetch_all(&store.pool)
    .await
    .map_err(StoreError::from)?;
    let mut events = Vec::new();
    for row in rows.iter().take(limit as usize) {
        let raw: String = row.try_get("event").map_err(StoreError::from)?;
        let value: serde_json::Value = serde_json::from_str(&raw).unwrap_or_default();
        let kind = value
            .get("type")
            .and_then(|v| v.as_str())
            .unwrap_or("event")
            .to_string();
        events.push(HistoryEvent {
            id: row.try_get("id").map_err(StoreError::from)?,
            at: row.try_get("at").map_err(StoreError::from)?,
            summary: summarize(&kind, &value),
            kind,
        });
    }
    let next = if rows.len() as i64 > limit {
        events.last().map(|e| e.id)
    } else {
        None
    };
    Ok(Json(HistoryPage { events, next }))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use chrono::Utc;
    use delilah_core::{Event, Task, TaskKey};
    use http_body_util::BodyExt;
    use serde_json::Value;
    use tower::ServiceExt;

    use crate::api::router;
    use crate::state::AppState;
    use crate::store::Store;

    async fn get(app: &axum::Router, uri: &str) -> (StatusCode, Value) {
        let res = app
            .clone()
            .oneshot(Request::get(uri).body(Body::empty()).unwrap())
            .await
            .unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    async fn setup(events: usize) -> axum::Router {
        let store = Store::in_memory().await.unwrap();
        let key = TaskKey::new("PROJ-1");
        store
            .create_task(&Task::new(key.clone(), "t", "project"))
            .await
            .unwrap();
        for ev in [Event::Start, Event::WorkspaceReady] {
            store.apply_event(&key, ev, Utc::now()).await.unwrap();
        }
        for i in 0..events {
            store
                .apply_event(
                    &key,
                    Event::PhaseReached {
                        phase: format!("p{i}"),
                    },
                    Utc::now(),
                )
                .await
                .unwrap();
        }
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-hist-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        router(AppState::new(store, config))
    }

    #[tokio::test]
    async fn pages_newest_first_with_a_cursor() {
        let app = setup(5).await;
        let (s, page) = get(&app, "/api/v1/tasks/PROJ-1/history?limit=2").await;
        assert_eq!(s, StatusCode::OK);
        let ev = page["events"].as_array().unwrap();
        assert_eq!(ev.len(), 2);
        assert_eq!(ev[0]["kind"], "phase-reached");
        assert_eq!(ev[0]["summary"], "phase-reached: p4");
        assert!(ev[0]["id"].as_i64().unwrap() > ev[1]["id"].as_i64().unwrap());
        let next = page["next"].as_i64().unwrap();
        assert_eq!(next, ev[1]["id"].as_i64().unwrap());

        let (_, p2) = get(
            &app,
            &format!("/api/v1/tasks/PROJ-1/history?limit=2&before={next}"),
        )
        .await;
        assert_eq!(p2["events"][0]["summary"], "phase-reached: p2");
        let (_, p3) = get(
            &app,
            "/api/v1/tasks/PROJ-1/history?limit=100&before=1000000",
        )
        .await;
        assert_eq!(p3["events"].as_array().unwrap().len(), 7);
        assert!(p3["next"].is_null());
    }

    #[tokio::test]
    async fn the_limit_is_capped_and_an_unknown_task_is_404() {
        let app = setup(1).await;
        let (s, page) = get(&app, "/api/v1/tasks/PROJ-1/history?limit=5000").await;
        assert_eq!(s, StatusCode::OK);
        assert!(page["events"].as_array().unwrap().len() <= 100);
        let (s, _) = get(&app, "/api/v1/tasks/NOPE-1/history").await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }
}
