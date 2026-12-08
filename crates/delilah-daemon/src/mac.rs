//! The Mac's state for the phone: `GET /api/v1/mac` and `POST /api/v1/mac/keep-awake`.
//! Keep-awake is a `caffeinate -i -w <daemon pid>` child: it stops with the daemon, and
//! dropping the handle (`kill_on_drop`) turns it off.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Mutex;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use tokio::process::{Child, Command};

use crate::api::ApiError;
use crate::state::AppState;

/// The program that keeps the Mac awake (`DELILAH_CAFFEINATE_BIN`, default `caffeinate`);
/// tests point it at a fake script. Not a `Config` field, like the mobile dir.
pub fn caffeinate_from(var_os: impl Fn(&str) -> Option<std::ffi::OsString>) -> PathBuf {
    match var_os("DELILAH_CAFFEINATE_BIN") {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => PathBuf::from("caffeinate"),
    }
}

pub struct Mac {
    program: PathBuf,
    on: Mutex<Option<(Child, DateTime<Utc>)>>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct MacState {
    pub keep_awake: bool,
    pub since: Option<DateTime<Utc>>,
}

impl Mac {
    pub fn new(program: PathBuf) -> Self {
        Self {
            program,
            on: Mutex::new(None),
        }
    }

    /// Whether the child is still running; one that died by itself counts as off.
    pub fn state(&self) -> MacState {
        let mut on = self.on.lock().unwrap();
        if let Some((child, _)) = on.as_mut()
            && !matches!(child.try_wait(), Ok(None))
        {
            *on = None;
        }
        MacState {
            keep_awake: on.is_some(),
            since: on.as_ref().map(|(_, at)| *at),
        }
    }

    pub fn set(&self, want: bool) -> Result<MacState, String> {
        let current = self.state();
        if want == current.keep_awake {
            return Ok(current);
        }
        let mut on = self.on.lock().unwrap();
        if want {
            let child = Command::new(&self.program)
                .args(["-i", "-w", &std::process::id().to_string()])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .kill_on_drop(true)
                .spawn()
                .map_err(|e| format!("could not start {}: {e}", self.program.display()))?;
            *on = Some((child, Utc::now()));
        } else {
            *on = None;
        }
        drop(on);
        Ok(self.state())
    }
}

pub async fn get(State(app): State<AppState>) -> Json<MacState> {
    Json(app.mac.state())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KeepAwake {
    on: bool,
}

pub async fn keep_awake(
    State(app): State<AppState>,
    Json(body): Json<KeepAwake>,
) -> Result<Json<MacState>, ApiError> {
    app.mac.set(body.on).map(Json).map_err(ApiError::internal)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use crate::config::Config;
    use crate::store::Store;

    /// A fake `caffeinate` that records its arguments and then waits.
    fn fake(dir: &std::path::Path) -> PathBuf {
        let path = dir.join("caffeinate");
        std::fs::write(
            &path,
            format!(
                "#!/bin/sh\necho \"$@\" > '{}'\nexec sleep 30\n",
                dir.join("args").display()
            ),
        )
        .unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    async fn setup(program: PathBuf) -> axum::Router {
        let mut app = AppState::new(Store::in_memory().await.unwrap(), Config::test_defaults());
        app.mac = std::sync::Arc::new(Mac::new(program));
        crate::api::router(app)
    }

    async fn call(app: &axum::Router, req: Request<Body>) -> (StatusCode, Value) {
        let res = app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        let bytes = http_body_util::BodyExt::collect(res.into_body())
            .await
            .unwrap()
            .to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    fn post(on: bool) -> Request<Body> {
        Request::post("/api/v1/mac/keep-awake")
            .header("content-type", "application/json")
            .body(Body::from(json!({ "on": on }).to_string()))
            .unwrap()
    }

    fn tmp() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("delilah-mac-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn keep_awake_runs_caffeinate_for_this_daemon_and_turns_off() {
        let dir = tmp();
        let app = setup(fake(&dir)).await;
        let (s, b) = call(
            &app,
            Request::get("/api/v1/mac").body(Body::empty()).unwrap(),
        )
        .await;
        assert_eq!(
            (s, b["keep_awake"].clone(), b["since"].clone()),
            (StatusCode::OK, json!(false), Value::Null)
        );

        let (s, b) = call(&app, post(true)).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(b["keep_awake"], json!(true));
        assert!(b["since"].is_string());
        for _ in 0..50 {
            if dir.join("args").exists() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        let args = std::fs::read_to_string(dir.join("args")).unwrap();
        assert_eq!(args.trim(), format!("-i -w {}", std::process::id()));

        // On again is a no-op that keeps the first start.
        let (_, again) = call(&app, post(true)).await;
        assert_eq!(again["since"], b["since"]);
        let (_, got) = call(
            &app,
            Request::get("/api/v1/mac").body(Body::empty()).unwrap(),
        )
        .await;
        assert_eq!(got["keep_awake"], json!(true));

        let (s, b) = call(&app, post(false)).await;
        assert_eq!((s, b["keep_awake"].clone()), (StatusCode::OK, json!(false)));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn a_missing_program_is_a_500_and_stays_off() {
        let app = setup(PathBuf::from("/nonexistent/caffeinate")).await;
        let (s, _) = call(&app, post(true)).await;
        assert_eq!(s, StatusCode::INTERNAL_SERVER_ERROR);
        let (_, b) = call(
            &app,
            Request::get("/api/v1/mac").body(Body::empty()).unwrap(),
        )
        .await;
        assert_eq!(b["keep_awake"], json!(false));
    }

    #[tokio::test]
    async fn a_child_that_exits_counts_as_off() {
        let dir = tmp();
        let path = dir.join("caffeinate");
        std::fs::write(&path, "#!/bin/sh\nexit 0\n").unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        let mac = Mac::new(path);
        mac.set(true).unwrap();
        for _ in 0..50 {
            if !mac.state().keep_awake {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert!(!mac.state().keep_awake);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_program_comes_from_its_variable() {
        let v = |x: &'static str| move |k: &str| (k == "DELILAH_CAFFEINATE_BIN").then(|| x.into());
        assert_eq!(caffeinate_from(v("/x/fake")), PathBuf::from("/x/fake"));
        assert_eq!(caffeinate_from(v("")), PathBuf::from("caffeinate"));
        assert_eq!(caffeinate_from(|_| None), PathBuf::from("caffeinate"));
    }
}
