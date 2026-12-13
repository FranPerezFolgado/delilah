//! HTTP API of the daemon. Every client (CLI, desktop app, mobile web) goes through
//! it: nothing else reads the database.

use axum::extract::{Path, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use chrono::Utc;
use delilah_core::{Event, Task, TaskKey};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tower_http::cors::{AllowOrigin, Any, CorsLayer};

use crate::state::AppState;
use crate::store::{EventRecord, Store, StoreError};
use crate::{
    actions, asks, changes, events, files, hooks, inbox, jira, live, permissions, preferences,
    projects, run, session_api, specs, terminal,
};

/// Origins of the desktop app (Tauri) and of its dev server. Nothing else may call the
/// API from a browser: JSON requests need a preflight that other origins fail.
const APP_ORIGINS: &[&str] = &[
    "tauri://localhost",
    "http://tauri.localhost",
    "http://localhost:1420",
];

pub fn router(state: AppState) -> Router {
    crate::push::spawn(state.clone());
    let preview = state.config.ui_origin.clone();
    let origins = APP_ORIGINS
        .iter()
        .copied()
        .chain(preview.as_deref())
        .filter_map(|o| HeaderValue::from_str(o).ok());
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods(Any)
        .allow_headers(Any);
    Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/tasks", get(list_tasks).post(create_task))
        .route(
            "/api/v1/tasks/{key}",
            get(get_task)
                .patch(update_task)
                .delete(crate::actions::delete),
        )
        .route(
            "/api/v1/tasks/{key}/events",
            get(list_events).post(post_event),
        )
        .route("/api/v1/tasks/{key}/history", get(crate::history::history))
        .route("/api/v1/tasks/{key}/terminal", get(terminal::task_terminal))
        .route(
            "/api/v1/tasks/{key}/runtime",
            post(crate::runtime_api::set_runtime),
        )
        .route(
            "/api/v1/tasks/{key}/sessions",
            get(session_api::list_for_task).post(session_api::open),
        )
        .route(
            "/api/v1/tasks/{key}/preview",
            get(crate::preview_api::get_preview)
                .post(crate::preview_api::start_preview)
                .delete(crate::preview_api::stop_preview),
        )
        .route("/api/v1/prs", get(crate::pr_api::summaries))
        .route(
            "/api/v1/tasks/{key}/prs",
            get(crate::pr_api::task_prs).post(crate::pr_api::open),
        )
        .route(
            "/api/v1/tasks/{key}/prs/proposal",
            get(crate::pr_api::proposal),
        )
        .route(
            "/api/v1/tasks/{key}/prs/refresh",
            post(crate::pr_api::refresh),
        )
        .route("/api/v1/tasks/{key}/prs/link", post(crate::pr_api::link))
        .route(
            "/api/v1/tasks/{key}/prs/{id}",
            axum::routing::delete(crate::pr_api::unlink),
        )
        .route(
            "/api/v1/pr-notices/{id}/forward",
            post(crate::pr_api::forward),
        )
        .route(
            "/api/v1/pr-notices/{id}/dismiss",
            post(crate::pr_api::dismiss),
        )
        .route("/api/v1/sessions", get(session_api::list_all))
        .route("/api/v1/activity", get(session_api::activity))
        .route(
            "/api/v1/activity/history",
            get(session_api::activity_history),
        )
        // PUT answers 400 for a bad name, a value over 64 KiB, or (for `agent-permissions`)
        // anything but the JSON strings "auto" or "default"; the stored value is kept.
        .route(
            "/api/v1/preferences/{key}",
            get(preferences::get).put(preferences::put),
        )
        .route(
            "/api/v1/sessions/{id}/terminal",
            get(terminal::session_terminal),
        )
        .route("/api/v1/sessions/{id}/live", get(live::session_live))
        .route("/api/v1/sessions/stop-all", post(actions::stop_all))
        .route("/api/v1/sessions/{id}/close", post(session_api::close))
        .route("/api/v1/sessions/{id}/reopen", post(session_api::reopen))
        .route(
            "/api/v1/sessions/{id}/allow-edits",
            post(session_api::allow_edits),
        )
        .route(
            "/api/v1/projects/{name}/sessions",
            post(session_api::open_in_project),
        )
        .route("/api/v1/tasks/{key}/reopen", post(actions::reopen))
        .route(
            "/api/v1/tasks/{key}/prs/{id}/merge",
            post(crate::pr_api::merge::merge),
        )
        .route(
            "/api/v1/tasks/{key}/review-comments",
            post(crate::pr_api::review::send),
        )
        .route(
            "/api/v1/tasks/{key}/prs/{id}/checks/rerun",
            post(crate::pr_api::checks::rerun),
        )
        .route(
            "/api/v1/tasks/{key}/prs/{id}/merge-when-green",
            put(crate::pr_api::armed::arm).delete(crate::pr_api::armed::disarm),
        )
        .route(
            "/api/v1/tasks/{key}/prs/{id}/ready",
            post(crate::pr_api::ready::ready),
        )
        .route("/api/v1/tasks/{key}/setup", get(crate::setup::info))
        .route("/api/v1/tasks/{key}/setup/log", get(crate::setup::log))
        .route(
            "/api/v1/tasks/{key}/subtasks",
            get(crate::api_hierarchy::subtasks),
        )
        .route(
            "/api/v1/tasks/{key}/make-parent-task",
            post(crate::api_hierarchy::make_parent_task),
        )
        .route(
            "/api/v1/tasks/{key}/attach",
            post(crate::api_hierarchy::attach),
        )
        .route(
            "/api/v1/tasks/{key}/detach",
            post(crate::api_hierarchy::detach),
        )
        .route(
            "/api/v1/tasks/{key}/push-branch",
            post(crate::api_hierarchy::push_branch),
        )
        .route(
            "/api/v1/tasks/{key}/base-status",
            get(crate::base_update::status),
        )
        .route(
            "/api/v1/tasks/{key}/update-branch",
            post(crate::base_update::update),
        )
        .route("/api/v1/inbox/{id}/dismiss", post(inbox::dismiss))
        .route("/api/v1/inbox/clear", post(inbox::clear))
        .route("/api/v1/inbox/restore", post(inbox::restore))
        .route("/api/v1/inbox/digest", get(inbox::digest))
        .route("/api/v1/inbox/digest/seen", post(inbox::digest_seen))
        .route(
            "/api/v1/push/subscription",
            axum::routing::put(crate::push::subscriptions::put)
                .delete(crate::push::subscriptions::delete),
        )
        .route("/api/v1/push/vapid", get(crate::push::subscriptions::vapid))
        .route("/api/v1/push/test", post(crate::push::send::test))
        .route(
            "/api/v1/passkey/register/start",
            post(crate::passkey::register_start),
        )
        .route(
            "/api/v1/passkey/register/finish",
            post(crate::passkey::register_finish),
        )
        .route(
            "/api/v1/passkey/verify/start",
            post(crate::passkey::verify_start),
        )
        .route(
            "/api/v1/passkey/verify/finish",
            post(crate::passkey::verify_finish),
        )
        .route("/api/v1/jira/issues/{key}/subtasks", get(jira::subtasks))
        .route(
            "/api/v1/jira/issues/{key}/import",
            get(crate::jira_import::get_preview).post(crate::jira_import::post_import),
        )
        .route(
            "/api/v1/sessions/{id}/runtime",
            post(crate::runtime_api::set_session_runtime),
        )
        .route("/api/v1/tasks/{key}/resume", post(actions::resume))
        .route("/api/v1/tasks/{key}/done", post(actions::done))
        .route("/api/v1/tasks/{key}/archive", post(actions::archive))
        .route("/api/v1/tasks/{key}/setup/retry", post(setup_retry))
        .route("/api/v1/tasks/{key}/setup/skip", post(setup_skip))
        .route("/api/v1/tasks/{key}/setup/cancel", post(setup_cancel))
        .route("/api/v1/usage", get(actions::usage))
        .route("/api/v1/mac", get(crate::mac::get))
        .route("/api/v1/mac/keep-awake", post(crate::mac::keep_awake))
        .route("/api/v1/events", get(events::stream))
        .route("/api/v1/logs", get(crate::logs::tail))
        .route("/api/v1/specs", get(specs::list))
        .route("/api/v1/inbox", get(inbox::list_query))
        .route("/api/v1/tasks/{key}/phase", post(crate::phases::set))
        .route(
            "/api/v1/tasks/{key}/saving-mode",
            post(crate::handoff::set_saving_mode),
        )
        .route("/api/v1/tasks/{key}/handoff", post(crate::handoff::act))
        .route("/api/v1/tasks/{key}/autopilot", post(crate::autopilot::act))
        .route("/api/v1/tasks/{key}/autofix", post(crate::autofix::act))
        .route(
            "/api/v1/tasks/{key}/review-hint/dismiss",
            post(crate::phases::dismiss),
        )
        .route("/api/v1/sessions/{id}/reply", post(inbox::reply))
        .route(
            "/api/v1/sessions/{id}/conversation",
            get(crate::conversation::get),
        )
        .route(
            "/api/v1/sessions/{id}/conversation/tools/{tool_use_id}",
            get(crate::conversation::tool),
        )
        .route(
            "/api/v1/sessions/{id}/messages",
            post(crate::conversation::send),
        )
        .route(
            "/api/v1/sessions/{id}/messages/{entry}",
            axum::routing::delete(crate::conversation::remove),
        )
        .route(
            "/api/v1/sessions/{id}/stop",
            post(crate::conversation::stop),
        )
        .route("/api/v1/tasks/{key}/changes", get(changes::list))
        .route("/api/v1/tasks/{key}/changes/diff", get(changes::diff))
        .route("/api/v1/tasks/{key}/tree", get(files::tree))
        .route("/api/v1/tasks/{key}/files", get(files::all))
        .route("/api/v1/tasks/{key}/file", get(files::get).put(files::put))
        .route("/api/v1/tasks/{key}/image", get(files::image))
        .route("/api/v1/tasks/{key}/spec", get(specs::of_task))
        .route("/api/v1/tasks/{key}/spec/files/{name}", get(specs::file))
        .route("/api/v1/jira", get(jira::status).put(jira::connect))
        .route("/api/v1/jira/issues", get(jira::issues))
        .route("/api/v1/jira/issues/{key}", get(jira::issue))
        .route(
            "/api/v1/projects",
            get(projects::list_projects).post(projects::add_project),
        )
        .route("/api/v1/projects/inspect", post(projects::inspect))
        .route(
            "/api/v1/projects/{name}",
            axum::routing::patch(projects::update_project).delete(projects::delete_project),
        )
        .route(
            "/api/v1/projects/{name}/settings",
            axum::routing::put(projects::update_settings),
        )
        .route("/api/v1/projects/{name}/skills", get(projects::skills))
        .route("/api/v1/projects/{name}/branches", get(projects::branches))
        .route(
            "/api/v1/tasks/{key}/attachments",
            post(crate::attachments::upload).layer(axum::extract::DefaultBodyLimit::max(
                crate::attachments::MAX_BYTES,
            )),
        )
        .route(
            "/api/v1/projects/{name}/submodules",
            get(projects::submodules),
        )
        .route(
            "/api/v1/projects/{name}/branch-name",
            post(crate::branch_name::propose_branch),
        )
        .route(
            "/api/v1/projects/{name}/suggest-submodules",
            post(projects::suggest_submodules),
        )
        .route("/api/v1/model-suggestion", post(crate::models::suggest))
        .route("/api/v1/runs", post(run::start_run_http))
        .route(
            "/api/v1/mobile",
            get(crate::mobile::get).put(crate::mobile::put),
        )
        .route("/m", get(crate::mobile::serve_root))
        .route("/m/", get(crate::mobile::serve))
        .route("/m/{*path}", get(crate::mobile::serve))
        .route(
            "/api/v1/devices/pairing",
            post(crate::auth::api::start_pairing),
        )
        .route("/api/v1/devices/pair", post(crate::auth::api::pair))
        .route("/api/v1/devices", get(crate::auth::api::list))
        .route(
            "/api/v1/devices/{id}",
            axum::routing::delete(crate::auth::api::revoke),
        )
        .route("/hooks/claude", post(hooks::claude_hook))
        .route("/hooks/claude/statusline", post(hooks::claude_statusline))
        .route("/hooks/claude/ask", post(asks::hook))
        .route("/hooks/claude/guard", post(hooks::guard_hook))
        .route("/api/v1/tasks/{key}/branch", post(crate::branching::retry))
        .route("/api/v1/asks/{id}/answer", post(asks::answer))
        .route("/api/v1/asks/{id}/release", post(asks::release))
        .route(
            "/api/v1/sessions/{id}/permissions/{ask}",
            post(permissions::answer),
        )
        .route_layer(middleware::from_fn(crate::auth::class::enforce))
        .fallback(crate::auth::class::unmatched)
        .with_state(state.clone())
        .layer(cors)
        .layer(middleware::from_fn_with_state((state, preview), guard))
}

/// Who may call the API, decided before any handler (spec 018, research R2):
/// 0. A proxy marker (`X-Forwarded-For`, `X-Forwarded-Host`, `Forwarded`,
///    `Tailscale-User-*`) means the request did not come straight from this Mac: never local.
/// 1. A loopback `Host` and no marker: a local caller. Today's rules: a browser `Origin`
///    other than the app's is refused (CORS alone is not enough: WebSockets skip it, and a
///    form POST with no body runs before CORS hides the reply) and the `Host` must be a
///    loopback name (DNS rebinding). The CLI, curl and the agents' hooks send no `Origin`.
/// 2. The tailnet `Host` with the mobile switch on: a remote caller. Its `Origin`, if any,
///    must be that host, and a valid device token is mandatory (`Authorization: Bearer`, or
///    the socket subprotocol): no or a bad token is a 401. Only the pairing redeem and the
///    static mobile app go without a token.
/// 3. Anything else: 403.
///
/// `preview` is the one more origin a preview daemon lets in (`DELILAH_UI_ORIGIN`).
async fn guard(
    State((app, preview)): State<(AppState, Option<String>)>,
    mut req: Request,
    next: Next,
) -> Response {
    use crate::auth::caller::{Caller, has_proxy_marker, origin_host, token_of};
    let headers = req.headers();
    let host = headers.get(header::HOST);
    let proxied = has_proxy_marker(headers);
    // Identity headers are a hint for the log, never a check (FR-066).
    if let Some(login) = headers.get("tailscale-user-login") {
        tracing::debug!(login = ?login, uri = %req.uri(), "request through a proxy");
    }
    let local = !proxied && host.is_none_or(|h| h.to_str().is_ok_and(is_loopback_host));
    if local {
        return match refusal(headers, preview.as_deref()) {
            Some(reason) => forbidden(&req, reason),
            None => {
                req.extensions_mut().insert(Caller::Local);
                next.run(req).await
            }
        };
    }
    let mobile = app.mobile_config();
    if !host.is_some_and(|h| h.to_str().is_ok_and(|h| mobile.is_tailnet_host(h))) {
        return forbidden(&req, "the Host must be a loopback address");
    }
    if let Some(origin) = headers.get(header::ORIGIN)
        && !origin
            .to_str()
            .ok()
            .and_then(origin_host)
            .is_some_and(|o| mobile.is_tailnet_host(o))
    {
        return forbidden(&req, "requests from other origins are not allowed");
    }
    if is_token_exempt(req.method(), req.uri().path()) {
        return next.run(req).await;
    }
    let device = match token_of(headers) {
        Some(token) => app.devices.find_by_token(token).await,
        None => Ok(None),
    };
    match device {
        Ok(Some(device)) => {
            if let Err(e) = app.devices.touch(&device.id).await {
                tracing::warn!("could not record a device's last use: {e}");
            }
            req.extensions_mut().insert(Caller::Device {
                id: device.id,
                name: device.name,
            });
            next.run(req).await
        }
        Ok(None) => {
            tracing::warn!(uri = %req.uri(), "refused: no valid device token");
            ApiError::new(StatusCode::UNAUTHORIZED, "a device token is required").into_response()
        }
        Err(e) => {
            // Not a 401: the phone would drop its token and need pairing again.
            tracing::error!("device lookup failed: {e}");
            ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "device lookup failed").into_response()
        }
    }
}

fn forbidden(req: &Request, reason: &'static str) -> Response {
    tracing::warn!(uri = %req.uri(), "refused: {reason}");
    ApiError::new(StatusCode::FORBIDDEN, reason).into_response()
}

/// Routes a remote caller may use with no token: the pairing redeem and the static mobile
/// app, which carry no data. The class layer still has to find them in its table.
fn is_token_exempt(method: &axum::http::Method, path: &str) -> bool {
    use axum::http::Method;
    (method == Method::POST && path == "/api/v1/devices/pair")
        || (matches!(*method, Method::GET | Method::HEAD)
            && (path == "/m" || path.starts_with("/m/")))
}

fn refusal(headers: &HeaderMap, preview: Option<&str>) -> Option<&'static str> {
    if let Some(origin) = headers.get(header::ORIGIN)
        && !APP_ORIGINS
            .iter()
            .copied()
            .chain(preview)
            .any(|o| origin == o)
    {
        return Some("requests from other origins are not allowed");
    }
    if let Some(host) = headers.get(header::HOST)
        && !host.to_str().is_ok_and(is_loopback_host)
    {
        return Some("the Host must be a loopback address");
    }
    None
}

/// `127.0.0.1:7420`, `localhost`, `[::1]:7420`… The port does not matter: a rebinding
/// page can only control the name.
fn is_loopback_host(host: &str) -> bool {
    let name = match host.strip_prefix('[') {
        Some(rest) => rest.split(']').next().unwrap_or(""),
        None => host.rsplit_once(':').map_or(host, |(name, _)| name),
    };
    name.eq_ignore_ascii_case("localhost")
        || name
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback())
}

/// The body of the action endpoints (`handoff`, `autopilot`): `{ "action": "…" }`.
#[derive(Debug, Deserialize)]
pub(crate) struct ActionReq {
    pub action: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Health {
    pub version: String,
    /// The binary this daemon runs and its modification time (Unix seconds) when it
    /// started: the app compares them with the `delilahd` it bundles and restarts the
    /// daemon after an update.
    #[serde(default)]
    pub exe: Option<String>,
    #[serde(default)]
    pub exe_mtime: Option<u64>,
    /// The absolute folder Delilah keeps its state in (`~/.delilah`).
    #[serde(default)]
    pub home: String,
}

/// A task saved without starting it: the backlog.
#[derive(Debug, Serialize, Deserialize)]
pub struct NewTask {
    /// May be empty for a `free` task: Delilah names it `LIBRE-<n>`.
    #[serde(default)]
    pub key: String,
    pub title: String,
    /// The project it will run against. The app and the CLI always send one; bare
    /// tasks (no project) are only for driving the state machine by hand.
    pub project: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    /// A task without a Jira ticket.
    #[serde(default)]
    pub free: bool,
    /// Where it will work once started: the project's checkout or a worktree.
    #[serde(default)]
    pub in_checkout: Option<bool>,
    /// Each phase in a fresh session; absent, the `saving-mode` preference.
    #[serde(default)]
    pub saving_mode: Option<bool>,
    /// Autopilot on: forces saving mode on, and conflicts with it being off.
    #[serde(default)]
    pub autopilot: Option<bool>,
    /// `project` (the default; `feature` is its old name), `prompt` or `none`.
    pub workflow: Option<String>,
    /// `chat` or `terminal`; absent, chat.
    #[serde(default)]
    pub view: Option<String>,
    /// CI autofix on or off; absent, the project's default decides.
    #[serde(default)]
    pub ci_autofix: Option<bool>,
    /// The model of all its sessions; absent or `null`, each phase's (`agent-models`).
    #[serde(default)]
    pub model: Option<delilah_core::AgentModel>,
    /// `parent_task` makes a parent task; a `parent_task` key makes a subtask of it.
    #[serde(default)]
    pub kind: Option<delilah_core::hierarchy::TaskKind>,
    /// The parent task of a new subtask: it takes that task's project.
    #[serde(default)]
    pub parent_task: Option<String>,
}

/// Whether a new task has CI autofix on: the explicit value wins, else the project
/// default (`always` on, `autopilot` on iff the task is autopilot, `off` off).
pub(crate) fn resolve_ci_autofix(
    explicit: Option<bool>,
    default: delilah_core::AutofixDefault,
    autopilot: bool,
) -> bool {
    use delilah_core::AutofixDefault::{Always, Autopilot, Off};
    explicit.unwrap_or(match default {
        Always => true,
        Autopilot => autopilot,
        Off => false,
    })
}

/// The 422 for a template that does not validate, with its field errors.
pub(crate) fn template_error(fields: Vec<delilah_core::FieldError>) -> ApiError {
    let summary = fields
        .iter()
        .map(|f| f.message.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    ApiError::invalid_fields(summary, fields)
}

/// Parses a `view` from a request; anything but `chat` or `terminal` is a 400.
fn parse_view(view: &str) -> Result<delilah_core::TaskView, ApiError> {
    delilah_core::TaskView::parse(view).ok_or_else(|| {
        ApiError::bad_request(format!(
            "view must be \"chat\" or \"terminal\", not {view:?}"
        ))
    })
}

/// A workflow named in a request; `feature` is the old name of `project`.
pub(crate) fn normalise_workflow(
    w: &str,
) -> Result<delilah_core::workflow::TaskWorkflow, ApiError> {
    delilah_core::workflow::TaskWorkflow::parse(w).map_err(ApiError::bad_request)
}

/// `POST /api/v1/tasks/{key}/setup/retry`: from `setup-failed`, runs the setup again.
async fn setup_retry(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<(StatusCode, Json<Task>), ApiError> {
    let key = TaskKey::new(key);
    crate::setup::retry(&app, &key).await?;
    accepted(&app, &key).await
}

/// `POST /api/v1/tasks/{key}/setup/skip`: from `setup-failed`, launches the agent.
async fn setup_skip(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<(StatusCode, Json<Task>), ApiError> {
    let key = TaskKey::new(key);
    crate::setup::skip(&app, &key).await?;
    accepted(&app, &key).await
}

/// `POST /api/v1/tasks/{key}/setup/cancel`: kills the running setup; the task ends
/// in `setup-failed` ("cancelled") a moment later.
async fn setup_cancel(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<(StatusCode, Json<Task>), ApiError> {
    let key = TaskKey::new(key);
    crate::setup::cancel(&app, &key).await?;
    accepted(&app, &key).await
}

async fn accepted(app: &AppState, key: &TaskKey) -> Result<(StatusCode, Json<Task>), ApiError> {
    let task = app
        .store
        .get_task(key)
        .await?
        .ok_or_else(|| ApiError::not_found(format!("no task {key}")))?;
    Ok((StatusCode::ACCEPTED, Json(task)))
}

async fn health(State(app): State<AppState>) -> Json<Health> {
    let (exe, exe_mtime) = EXE.get_or_init(running_binary).clone();
    Json(Health {
        version: env!("CARGO_PKG_VERSION").into(),
        exe,
        exe_mtime,
        home: app.config.home.display().to_string(),
    })
}

static EXE: std::sync::OnceLock<(Option<String>, Option<u64>)> = std::sync::OnceLock::new();

/// Records which binary is running. Call it first thing, before an update can replace it.
pub fn health_init() {
    EXE.get_or_init(running_binary);
}

fn running_binary() -> (Option<String>, Option<u64>) {
    let Ok(exe) = std::env::current_exe() else {
        return (None, None);
    };
    let mtime = std::fs::metadata(&exe)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs());
    (Some(exe.display().to_string()), mtime)
}

/// A task as the API shows it: the stored task plus the progress of a parent task.
#[derive(Debug, Serialize)]
pub struct TaskDto {
    #[serde(flatten)]
    pub task: Task,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtask_progress: Option<delilah_core::hierarchy::Progress>,
}

/// Tasks with the progress of their parent tasks: one progress query per parent task.
async fn with_progress(store: &Store, tasks: Vec<Task>) -> Result<Vec<TaskDto>, ApiError> {
    let mut out = Vec::with_capacity(tasks.len());
    for task in tasks {
        let subtask_progress = match task.kind {
            delilah_core::hierarchy::TaskKind::ParentTask => Some(
                crate::integration::progress(store, &task.key)
                    .await
                    .map_err(|e| ApiError::internal(e.to_string()))?,
            ),
            _ => None,
        };
        out.push(TaskDto {
            task,
            subtask_progress,
        });
    }
    Ok(out)
}

async fn list_tasks(State(store): State<Store>) -> Result<Json<Vec<TaskDto>>, ApiError> {
    let tasks = store.list_tasks().await?;
    Ok(Json(with_progress(&store, tasks).await?))
}

/// `POST /tasks`: a [`NewTask`] and, on create only, whether it runs in chat mode.
#[derive(Debug, Deserialize)]
struct CreateTask {
    #[serde(flatten)]
    new: NewTask,
    #[serde(default)]
    chat_mode: bool,
    /// The first message of a `prompt` task, a template (`{ticket}` `{title}` `{task}`;
    /// literal braces doubled), stored as its `start_message`. Given without a
    /// `workflow`, it implies `prompt`.
    #[serde(default)]
    prompt: Option<String>,
    /// A branch to check against the project's `/branches` (422 when unknown). The task is
    /// not stored with it: the base is chosen when the task is launched.
    #[serde(default)]
    base_branch: Option<String>,
}

async fn create_task(
    State(app): State<AppState>,
    caller: Option<axum::Extension<crate::auth::caller::Caller>>,
    Json(body): Json<CreateTask>,
) -> Result<(StatusCode, Json<Task>), ApiError> {
    let base = crate::branching::checked_base(
        &app,
        body.new.project.as_deref(),
        body.base_branch.as_deref(),
    )
    .await?;
    if let Some(axum::Extension(crate::auth::caller::Caller::Device { name, .. })) = &caller {
        tracing::info!(device = %name, project = ?body.new.project, base = ?base, "task launched from a device");
    }
    let mut task = build_task_with(&app, body.new, body.prompt).await?;
    task.chat_mode = body.chat_mode;
    app.store.create_task(&task).await?;
    app.emit(crate::events::Topic::Tasks);
    Ok((StatusCode::CREATED, Json(task)))
}

/// Everything `POST /tasks` does short of storing: validates, resolves the project and
/// key, and builds the backlog task.
pub(crate) async fn build_task(app: &AppState, new: NewTask) -> Result<Task, ApiError> {
    build_task_with(app, new, None).await
}

/// [`build_task`] with the `prompt` the task starts with, if any.
async fn build_task_with(
    app: &AppState,
    new: NewTask,
    prompt: Option<String>,
) -> Result<Task, ApiError> {
    let (spec, defaults) = resolve_new_task(app, new, prompt).await?;
    Ok(new_task(spec, &defaults))
}

/// The lookups and checks of a new task: project, free key, parent task, hierarchy
/// rules, project defaults.
pub(crate) async fn resolve_new_task(
    app: &AppState,
    new: NewTask,
    prompt: Option<String>,
) -> Result<(NewTaskSpec, Defaults), ApiError> {
    if new.title.trim().is_empty() {
        return Err(ApiError::bad_request("say what the task is about"));
    }
    check_autopilot(new.autopilot, new.saving_mode)?;
    let view = new.view.as_deref().map(parse_view).transpose()?;
    use delilah_core::hierarchy::{self, Refusal, TaskKind};
    let refused = |r: Refusal, detail: Value| ApiError::refused(app.lang(), r, detail);
    // The hierarchy rules, before anything is allocated: a subtask takes its parent
    // task's project; a parent task cannot have a parent.
    let parent_key = new.parent_task.as_deref().map(TaskKey::new);
    let kind = match (new.kind, &parent_key) {
        (Some(TaskKind::ParentTask), Some(_)) => {
            return Err(refused(Refusal::Nesting, Value::Null));
        }
        (Some(TaskKind::ParentTask), None) => TaskKind::ParentTask,
        (Some(TaskKind::Subtask), None) => {
            return Err(refused(Refusal::NotAParentTask, Value::Null));
        }
        (_, Some(_)) => TaskKind::Subtask,
        _ => TaskKind::Normal,
    };
    let mut project_name = new.project.clone();
    if let Some(pk) = &parent_key {
        let parent = app.store.get_task(pk).await?;
        let archived = match &parent {
            Some(p) => p.status.is_terminal() && app.store.workspace(&p.key).await?.is_none(),
            None => false,
        };
        hierarchy::check_new_subtask(parent.as_ref(), archived, new.project.as_deref()).map_err(
            |r| {
                let detail = match r {
                    Refusal::ProjectMismatch => json!({ "project": new.project }),
                    _ => json!({ "key": pk.as_str() }),
                };
                refused(r, detail)
            },
        )?;
        project_name = parent.and_then(|p| p.project);
    }
    let project = match &project_name {
        Some(name) => Some(app.store.project(name).await?),
        None => None,
    };
    let key = match new.free && new.key.trim().is_empty() {
        true => crate::run::next_free_key(app).await?,
        false => new.key,
    };
    let key = TaskKey::parse(key).map_err(|e| ApiError::bad_request(e.to_string()))?;
    // Stored normalised: `feature` (the old name) becomes `project`.
    let requested = match kind {
        // No agent runs phases on a parent task.
        TaskKind::ParentTask => Some(delilah_core::workflow::TaskWorkflow::None),
        _ => new
            .workflow
            .as_deref()
            .map(normalise_workflow)
            .transpose()?,
    };
    let is_parent_task = kind == TaskKind::ParentTask;
    let message = prompt.filter(|p| !p.trim().is_empty() && !is_parent_task);
    if let Some(m) = &message {
        let fields = delilah_core::workflow::validate("prompt", m, false);
        if !fields.is_empty() {
            return Err(template_error(fields));
        }
    }
    use delilah_core::workflow::TaskWorkflow;
    // An explicit `prompt` start needs its message; only stored legacy tasks go without.
    if requested == Some(TaskWorkflow::Prompt) && message.is_none() {
        return Err(template_error(delilah_core::workflow::validate(
            "prompt", "", false,
        )));
    }
    let workflow = match (requested, &message) {
        (Some(TaskWorkflow::None), _) => TaskWorkflow::None,
        (Some(TaskWorkflow::Prompt), _) | (_, Some(_)) => TaskWorkflow::Prompt,
        _ => TaskWorkflow::Project,
    };
    // A `prompt` task with no message is the legacy shape: it starts with nothing.
    let start_message = message.filter(|_| workflow == TaskWorkflow::Prompt);
    let phased = project
        .as_ref()
        .is_some_and(|p| delilah_core::workflow::is_phased(workflow, &p.settings));
    let workflow = workflow.as_str().to_string();
    let autopilot_on = new.autopilot == Some(true) && !is_parent_task;
    if autopilot_on
        && !crate::autopilot::allowed(&key, &workflow, project.as_ref().map(|p| &p.settings))
    {
        return Err(crate::autopilot::not_spec_workflow(&key));
    }
    let ci_autofix = !is_parent_task
        && resolve_ci_autofix(
            new.ci_autofix,
            project
                .as_ref()
                .map(|p| p.settings.ci_autofix)
                .unwrap_or_default(),
            autopilot_on,
        );
    // Saving mode, autopilot and hand-offs are for phased tasks only.
    let saving_mode = phased
        && !is_parent_task
        && match new.saving_mode {
            Some(on) => on,
            None => crate::handoff::saving_mode_preference(app).await,
        };
    let spec = NewTaskSpec {
        key,
        title: new.title,
        kind,
        parent_task: parent_key,
        project: project.map(|p| p.name),
    };
    let defaults = Defaults {
        workflow,
        start_message,
        ci_autofix,
        saving_mode,
        autopilot: autopilot_on,
        notes: new.notes,
        in_checkout: new.in_checkout,
        model: new.model,
        view: view.unwrap_or_default(),
    };
    Ok((spec, defaults))
}

/// What identifies a new task: all resolved, nothing left to look up.
pub(crate) struct NewTaskSpec {
    pub key: TaskKey,
    pub title: String,
    pub kind: delilah_core::hierarchy::TaskKind,
    pub parent_task: Option<TaskKey>,
    /// The project's name, already looked up.
    pub project: Option<String>,
}

/// The values a new task starts with, already resolved against the project and the
/// preferences (see [`resolve_new_task`]).
#[derive(Debug, Clone)]
pub(crate) struct Defaults {
    /// The stored workflow name (`project`, `prompt` or `none`).
    pub workflow: String,
    pub start_message: Option<String>,
    pub ci_autofix: bool,
    pub saving_mode: bool,
    /// Autopilot on: forces saving mode on.
    pub autopilot: bool,
    pub notes: Option<String>,
    pub in_checkout: Option<bool>,
    pub model: Option<delilah_core::AgentModel>,
    pub view: delilah_core::TaskView,
}

impl Default for Defaults {
    fn default() -> Self {
        Self {
            workflow: delilah_core::workflow::TaskWorkflow::Project
                .as_str()
                .to_string(),
            start_message: None,
            ci_autofix: false,
            saving_mode: false,
            autopilot: false,
            notes: None,
            in_checkout: None,
            model: None,
            view: Default::default(),
        }
    }
}

/// The backlog task for a resolved spec and defaults; pure, no lookups.
pub(crate) fn new_task(spec: NewTaskSpec, d: &Defaults) -> Task {
    use delilah_core::hierarchy::TaskKind;
    let mut task = Task::new(spec.key, spec.title.trim(), d.workflow.clone());
    task.kind = spec.kind;
    task.parent_task = spec.parent_task;
    if crate::branching::is_free(&task.key) {
        task.title_source = delilah_core::TitleSource::Initial;
    }
    task.ci_autofix = d.ci_autofix;
    task.project = spec.project;
    task.notes = d.notes.clone().filter(|n| !n.trim().is_empty());
    task.in_checkout = if spec.kind == TaskKind::Normal {
        d.in_checkout
    } else {
        Some(false)
    };
    task.model = d.model;
    task.view = d.view;
    task.start_message = d.start_message.clone();
    task.saving_mode = d.saving_mode;
    if d.autopilot {
        task.saving_mode = true;
        task.autopilot = Some(crate::autopilot::fresh());
    }
    task
}

/// `autopilot: true` with `saving_mode: false` is a contradiction.
fn check_autopilot(autopilot: Option<bool>, saving_mode: Option<bool>) -> Result<(), ApiError> {
    match (autopilot, saving_mode) {
        (Some(true), Some(false)) => Err(ApiError::bad_request(
            "autopilot needs saving mode: it cannot run with saving mode off",
        )),
        _ => Ok(()),
    }
}

/// Edits a backlog task (title, notes, project, workflow, where); 409 once it has started.
/// The title alone can change on any task but an archived one; the view, saving mode and
/// autopilot change in any state.
async fn update_task(
    State(app): State<AppState>,
    Path(key): Path<String>,
    Json(body): Json<UpdateTask>,
) -> Result<Json<Task>, ApiError> {
    let UpdateTask {
        mut change,
        saving_mode,
        autopilot,
        view,
        ci_autofix,
        model,
    } = body;
    check_autopilot(autopilot, saving_mode)?;
    let view = view.as_deref().map(parse_view).transpose()?;
    if let Some(title) = &mut change.title {
        *title = title.trim().to_string();
        if title.is_empty() {
            return Err(ApiError::bad_request("a task needs a title"));
        }
    }
    let key = TaskKey::new(key);
    // Everything about the start is checked before anything is written.
    let phased = check_start_change(&app, &key, &mut change, autopilot).await?;
    // Saving mode exists only in a phased workflow (FR-009); refused before any write.
    if saving_mode == Some(true) {
        let phased = match phased {
            Some(p) => p,
            None => crate::run::is_phased_task(&app, &key).await,
        };
        if !phased {
            return Err(crate::handoff::not_phased(&app, &key));
        }
    }
    // A real autofix change on a finished task is refused (409 `terminal`, as the route)
    // before anything else is written.
    if let Some(on) = ci_autofix
        && let Some(t) = app.store.get_task(&key).await?
        && t.status.is_terminal()
        && t.ci_autofix != on
    {
        return Err(ApiError::conflict_reason(
            format!("task {key} is finished"),
            "terminal",
        ));
    }
    // A view-only change works in any state; a title alone, on any task but an archived
    // one; the rest edits the backlog.
    let title_only = change.notes.is_none()
        && change.project.is_none()
        && change.workflow.is_none()
        && change.start_message.is_none()
        && change.in_checkout.is_none();
    let mut task =
        if (view.is_some() || ci_autofix.is_some() || model.is_some()) && change.is_empty() {
            app.store
                .get_task(&key)
                .await?
                .ok_or_else(|| crate::store::StoreError::NotFound(key.clone()))?
        } else {
            match &change.title {
                Some(title) if title_only => app.store.set_title(&key, title).await?,
                _ => app.store.update_backlog_task(&key, &change).await?,
            }
        };
    if let Some(on) = ci_autofix.filter(|on| *on != task.ci_autofix) {
        // The toggle's side effects (reset or cancel, evaluate) and its 409 on a finished
        // task, as the `autofix` route has them.
        crate::autofix::set(&app, &key, on).await?;
        task.ci_autofix = on;
    }
    if let Some(model) = model.filter(|m| *m != task.model) {
        task = app.store.set_model(&key, model).await?;
    }
    if let Some(view) = view.filter(|v| *v != task.view) {
        task = app.store.set_view(&key, view).await?;
    }
    // A task that ends up not phased runs with saving mode (and autopilot) off.
    if phased == Some(false) && task.saving_mode {
        task = crate::handoff::apply_saving_mode(&app, &key, false).await?;
    }
    if let Some(on) = saving_mode.filter(|on| *on != task.saving_mode) {
        task = crate::handoff::apply_saving_mode(&app, &key, on).await?;
    }
    if let Some(on) = autopilot {
        if on && !crate::autopilot::allowed_for(&app, &task).await? {
            return Err(crate::autopilot::not_spec_workflow(&key));
        }
        // On brings saving mode with it; off leaves it as it is. A paused or finished
        // autopilot stays as it is (`resume` continues it), like `turn_on`.
        app.store
            .update_autopilot(&key, |current| match on {
                true => current.is_none().then(|| Some(crate::autopilot::fresh())),
                false => current.is_some().then_some(None),
            })
            .await?;
        task = app.store.get_task(&key).await?.unwrap_or(task);
    }
    app.emit(crate::events::Topic::Tasks);
    Ok(Json(task))
}

/// Validates the start fields of a `PATCH` (`workflow`, `start_message`, `project`) and
/// normalises them in `change`, so a bad one leaves the task untouched. Returns whether
/// the task would be phased after the change, or `None` if the change does not touch it.
async fn check_start_change(
    app: &AppState,
    key: &TaskKey,
    change: &mut crate::store::BacklogChange,
    autopilot: Option<bool>,
) -> Result<Option<bool>, ApiError> {
    use delilah_core::workflow::{self, TaskWorkflow};
    if change.workflow.is_none() && change.start_message.is_none() && change.project.is_none() {
        return Ok(None);
    }
    let task = app
        .store
        .get_task(key)
        .await?
        .ok_or_else(|| StoreError::NotFound(key.clone()))?;
    let requested = change
        .workflow
        .as_deref()
        .map(normalise_workflow)
        .transpose()?;
    // `Some(None)` = a blank message, which clears it.
    let given = change
        .start_message
        .as_ref()
        .map(|m| Some(m.clone()).filter(|m| !m.trim().is_empty()));
    let workflow = match (requested, &given) {
        (Some(w), _) => w,
        (None, Some(Some(_))) => TaskWorkflow::Prompt,
        // An unreadable stored workflow starts with nothing.
        (None, _) => TaskWorkflow::parse(&task.workflow).unwrap_or(TaskWorkflow::None),
    };
    if let Some(Some(message)) = &given {
        let fields = workflow::validate("start_message", message, false);
        if !fields.is_empty() {
            return Err(template_error(fields));
        }
    }
    if change.workflow.is_some() || given.is_some() {
        change.workflow = Some(workflow.as_str().to_string());
        change.start_message = Some(String::new());
        if workflow == TaskWorkflow::Prompt {
            let message = match given {
                Some(m) => m,
                None => task.start_message.clone().filter(|m| !m.trim().is_empty()),
            };
            let Some(message) = message else {
                return Err(template_error(workflow::validate(
                    "start_message",
                    "",
                    false,
                )));
            };
            change.start_message = Some(message);
        }
    }
    let project = match change.project.as_ref().or(task.project.as_ref()) {
        Some(name) => Some(app.store.project(name).await?),
        None => None,
    };
    let settings = project.as_ref().map(|p| &p.settings);
    if autopilot == Some(true) && !crate::autopilot::allowed(key, workflow.as_str(), settings) {
        return Err(crate::autopilot::not_spec_workflow(key));
    }
    Ok(Some(
        settings.is_some_and(|s| workflow::is_phased(workflow, s)),
    ))
}

/// `PATCH /api/v1/tasks/{key}`: the backlog change (backlog only) plus saving mode,
/// autopilot and `view`, which work in any state.
#[derive(Debug, Deserialize)]
struct UpdateTask {
    #[serde(flatten)]
    change: crate::store::BacklogChange,
    #[serde(default)]
    saving_mode: Option<bool>,
    #[serde(default)]
    autopilot: Option<bool>,
    #[serde(default)]
    view: Option<String>,
    /// Absent leaves it as it is: the project default applies only at creation.
    #[serde(default)]
    ci_autofix: Option<bool>,
    /// Absent leaves it; `null` goes back to each phase's model. Takes effect in the
    /// task's next new session: a running one keeps its model.
    #[serde(default, deserialize_with = "crate::models::present")]
    model: Option<Option<delilah_core::AgentModel>>,
}

async fn get_task(
    State(store): State<Store>,
    Path(key): Path<String>,
) -> Result<Json<TaskDto>, ApiError> {
    let key = TaskKey::new(key);
    let task = store
        .get_task(&key)
        .await?
        .ok_or(StoreError::NotFound(key))?;
    let dto = with_progress(&store, vec![task])
        .await?
        .pop()
        .expect("one task in, one out");
    Ok(Json(dto))
}

async fn list_events(
    State(store): State<Store>,
    Path(key): Path<String>,
) -> Result<Json<Vec<EventRecord>>, ApiError> {
    Ok(Json(store.events(&TaskKey::new(key)).await?))
}

async fn post_event(
    State(store): State<Store>,
    Path(key): Path<String>,
    Json(event): Json<Event>,
) -> Result<Json<Task>, ApiError> {
    Ok(Json(
        store
            .apply_event(&TaskKey::new(key), event, Utc::now())
            .await?,
    ))
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ErrorBody {
    pub error: String,
    /// Refused because work in a worktree would be lost: the client may offer to force it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unpushed: bool,
    /// For a 422 on a form: each problem, tied to its field.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fields: Vec<delilah_core::FieldError>,
    /// A task paused by the limit: when it resumes by itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resume_at: Option<chrono::DateTime<Utc>>,
    /// Why a 409 happened, for the client to tell apart (`no-commits`, `has-pr`...).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

pub struct ApiError {
    pub(crate) status: StatusCode,
    pub(crate) message: String,
    pub(crate) unpushed: bool,
    pub(crate) fields: Vec<delilah_core::FieldError>,
    pub(crate) resume_at: Option<chrono::DateTime<Utc>>,
    pub(crate) reason: Option<String>,
    /// A hierarchy refusal's own body (`{ error: <reason>, message, ...detail }`).
    pub(crate) refusal: Option<Value>,
}

impl ApiError {
    /// A 409 for a parent task / subtask rule, with the contract's body.
    pub fn refused(
        lang: crate::lang::Lang,
        r: delilah_core::hierarchy::Refusal,
        detail: Value,
    ) -> Self {
        let body = crate::lang::refusal_body(lang, r, detail);
        let message = body["message"].as_str().unwrap_or_default().to_string();
        Self {
            refusal: Some(body),
            ..Self::conflict(message)
        }
    }

    /// A 422 that names the fields at fault.
    pub fn invalid_fields(
        message: impl Into<String>,
        fields: Vec<delilah_core::FieldError>,
    ) -> Self {
        Self {
            fields,
            ..Self::unprocessable(message)
        }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, message)
    }

    pub fn unprocessable(message: impl Into<String>) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, message)
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new(StatusCode::CONFLICT, message)
    }

    /// A 409 the client tells apart by `reason`.
    pub fn conflict_reason(message: impl Into<String>, reason: &str) -> Self {
        Self {
            reason: Some(reason.to_string()),
            ..Self::conflict(message)
        }
    }

    /// A 409 for work that would be lost; `?force=true` goes ahead anyway.
    pub fn unpushed(message: impl Into<String>) -> Self {
        Self {
            unpushed: true,
            ..Self::conflict(message)
        }
    }

    /// A 409 for a task paused by the limit; the body says when it resumes.
    pub fn paused(message: impl Into<String>, resume_at: chrono::DateTime<Utc>) -> Self {
        Self {
            resume_at: Some(resume_at),
            ..Self::conflict(message)
        }
    }

    pub fn too_large(message: impl Into<String>) -> Self {
        Self::new(StatusCode::PAYLOAD_TOO_LARGE, message)
    }

    pub fn unsupported_type(message: impl Into<String>) -> Self {
        Self::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, message)
    }

    pub fn message(&self) -> &str {
        &self.message
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, message)
    }

    pub(crate) fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
            unpushed: false,
            fields: Vec::new(),
            resume_at: None,
            reason: None,
            refusal: None,
        }
    }
}

impl From<StoreError> for ApiError {
    fn from(e: StoreError) -> Self {
        let status = match &e {
            StoreError::NotFound(_) | StoreError::ProjectNotFound(_) => StatusCode::NOT_FOUND,
            StoreError::AlreadyExists(_)
            | StoreError::NotInBacklog(_)
            | StoreError::ProjectExists(_)
            | StoreError::Transition(_) => StatusCode::CONFLICT,
            StoreError::Db(_)
            | StoreError::Migrate(_)
            | StoreError::Json(_)
            | StoreError::Corrupt(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };
        Self::new(status, e.to_string())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        if self.status.is_server_error() {
            tracing::error!(error = %self.message, "request failed");
        }
        if let Some(body) = self.refusal {
            return (self.status, Json(body)).into_response();
        }
        (
            self.status,
            Json(ErrorBody {
                error: self.message,
                unpushed: self.unpushed,
                fields: self.fields,
                resume_at: self.resume_at,
                reason: self.reason,
            }),
        )
            .into_response()
    }
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;

    async fn call(
        app: &Router,
        method: &str,
        uri: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(uri);
        let body = match body {
            Some(json) => {
                req = req.header("content-type", "application/json");
                Body::from(json.to_string())
            }
            None => Body::empty(),
        };
        let res = app.clone().oneshot(req.body(body).unwrap()).await.unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let value = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap()
        };
        (status, value)
    }

    async fn app() -> Router {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-api-{}", uuid::Uuid::new_v4())),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        router(AppState::new(Store::in_memory().await.unwrap(), config))
    }

    #[tokio::test]
    async fn health_tells_the_home_folder() {
        let app = app().await;
        let (status, body) = call(&app, "GET", "/api/v1/health", None).await;
        assert_eq!(status, StatusCode::OK);
        let home = body["home"].as_str().unwrap();
        assert!(std::path::Path::new(home).is_absolute());
        assert!(home.contains("delilah-api-"));
    }

    #[tokio::test]
    async fn every_new_route_is_registered() {
        let app = app().await;
        let ids = Some(json!({ "ids": [] }));
        let routes = [
            ("POST", "/api/v1/tasks/T-1/reopen", None),
            ("POST", "/api/v1/tasks/T-1/prs/1/merge", None),
            (
                "POST",
                "/api/v1/tasks/T-1/review-comments",
                Some(json!({ "comments": [] })),
            ),
            (
                "POST",
                "/api/v1/tasks/T-1/prs/1/checks/rerun",
                Some(json!({ "name": "build" })),
            ),
            ("PUT", "/api/v1/tasks/T-1/prs/1/merge-when-green", None),
            ("DELETE", "/api/v1/tasks/T-1/prs/1/merge-when-green", None),
            ("GET", "/api/v1/tasks/T-1/setup", None),
            ("GET", "/api/v1/tasks/T-1/setup/log", None),
            ("GET", "/api/v1/tasks/T-1/base-status", None),
            ("POST", "/api/v1/tasks/T-1/update-branch", None),
            ("POST", "/api/v1/inbox/question%3AT-1%3Aa%3A1/dismiss", None),
            ("POST", "/api/v1/inbox/clear", None),
            ("POST", "/api/v1/inbox/restore", ids),
            ("GET", "/api/v1/jira/issues/T-1/subtasks", None),
            (
                "POST",
                "/api/v1/sessions/s1/runtime",
                Some(json!({ "mode": "chat" })),
            ),
        ];
        for (method, uri, body) in routes {
            // A missing route is axum's bare 404/405; a handler's own 404/409 carries
            // the ApiError JSON body.
            let (status, body) = call(&app, method, uri, body).await;
            let missing = matches!(
                status,
                StatusCode::NOT_FOUND | StatusCode::METHOD_NOT_ALLOWED
            ) && body.get("error").is_none();
            assert!(!missing, "{method} {uri}: route not registered");
        }
    }

    /// The API with a `web` repo project registered (its folder is never touched).
    async fn app_with_project() -> (Router, AppState) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-api-{}", uuid::Uuid::new_v4())),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        state
            .store
            .create_project(&delilah_core::Project {
                name: "web".into(),
                path: "/w/web".into(),
                kind: delilah_core::ProjectKind::Repo,
                workflow: "prompt".into(),
                settings: crate::autopilot::feature_settings(),
                preview_command: None,
            })
            .await
            .unwrap();
        (router(state.clone()), state)
    }

    fn git_in(dir: &std::path::Path, args: &[&str]) {
        let out = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "user.name=t", "-c", "user.email=t@t"])
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "git {args:?}");
    }

    /// A task `key` with a real repo as workspace, branchless (detached) when `branch`
    /// is empty.
    async fn task_in_repo(state: &AppState, key: &str, branch: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("delilah-api-ws-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        git_in(&root, &["init", "-q", "-b", "main"]);
        git_in(&root, &["commit", "-q", "--allow-empty", "-m", "base"]);
        if branch.is_empty() {
            git_in(&root, &["checkout", "-q", "--detach"]);
        } else {
            git_in(&root, &["checkout", "-q", "-b", branch]);
        }
        let key = TaskKey::new(key);
        state
            .store
            .create_task(&Task::new(key.clone(), "Idea", "project"))
            .await
            .unwrap();
        let ws = delilah_git::Workspace {
            path: root.clone(),
            branch: branch.into(),
            kind: delilah_core::ProjectKind::Repo,
            submodules: vec![],
        };
        state.store.save_workspace(&key, &root, &ws).await.unwrap();
        state
            .store
            .set_spec_dirs_at_start(&key, Some(&[]))
            .await
            .unwrap();
        state
            .store
            .set_started_branchless(&key, branch.is_empty())
            .await
            .unwrap();
        root
    }

    #[tokio::test]
    async fn the_branch_route_retries_a_free_task() {
        let (app, state) = app_with_project().await;
        let root = task_in_repo(&state, "LIBRE-1", "").await;
        state
            .store
            .set_branch_error(&TaskKey::new("LIBRE-1"), Some("old"))
            .await
            .unwrap();
        let folder = root.join("specs/005-y");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("spec.md"), "# Feature Specification: Y\n").unwrap();
        let (status, task) = call(&app, "POST", "/api/v1/tasks/LIBRE-1/branch", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(task["key"], "LIBRE-1");
        assert_eq!(task["branch_error"], Value::Null);
        let (_, ws) = state
            .store
            .workspace(&TaskKey::new("LIBRE-1"))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ws.branch, "005-y");
        // Now on its branch: nothing to retry.
        let (status, _) = call(&app, "POST", "/api/v1/tasks/LIBRE-1/branch", None).await;
        assert_eq!(status, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn the_branch_route_answers_404_and_409() {
        let (app, state) = app_with_project().await;
        let (status, _) = call(&app, "POST", "/api/v1/tasks/LIBRE-9/branch", None).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        task_in_repo(&state, "PROJ-1", "").await;
        let (status, _) = call(&app, "POST", "/api/v1/tasks/PROJ-1/branch", None).await;
        assert_eq!(status, StatusCode::CONFLICT);
        task_in_repo(&state, "LIBRE-2", "006-z").await;
        let (status, _) = call(&app, "POST", "/api/v1/tasks/LIBRE-2/branch", None).await;
        assert_eq!(status, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn the_guard_route_allows_and_checks_the_task_name() {
        let (app, state) = app_with_project().await;
        task_in_repo(&state, "LIBRE-3", "").await;
        let read = json!({ "tool_name": "Read", "tool_input": { "file_path": "a" } });
        let (status, body) = call(
            &app,
            "POST",
            "/hooks/claude/guard?task=LIBRE-3&session=s",
            Some(read.clone()),
        )
        .await;
        assert_eq!((status, body), (StatusCode::OK, json!({})));
        let (status, _) = call(
            &app,
            "POST",
            "/hooks/claude/guard?task=..&session=s",
            Some(read),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let edit = json!({ "tool_name": "Edit", "tool_input": { "file_path": "src/a.rs" } });
        let (status, body) = call(
            &app,
            "POST",
            "/hooks/claude/guard?task=LIBRE-3&session=s",
            Some(edit),
        )
        .await;
        assert_eq!((status, body), (StatusCode::OK, json!({})));
        let (_, ws) = state
            .store
            .workspace(&TaskKey::new("LIBRE-3"))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ws.branch, "idea");
    }

    /// A real repo registered as project `repo`, on branches `main` and `dev`.
    async fn app_with_branches() -> (Router, std::path::PathBuf) {
        let (app, state) = app_with_project().await;
        let root = std::env::temp_dir().join(format!("delilah-api-br-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        git_in(&root, &["init", "-q", "-b", "main"]);
        git_in(&root, &["commit", "-q", "--allow-empty", "-m", "x"]);
        git_in(&root, &["branch", "dev"]);
        state
            .store
            .create_project(&delilah_core::Project {
                name: "repo".into(),
                path: root.clone(),
                kind: delilah_core::ProjectKind::Repo,
                workflow: "prompt".into(),
                settings: crate::autopilot::feature_settings(),
                preview_command: None,
            })
            .await
            .unwrap();
        (app, root)
    }

    #[tokio::test]
    async fn a_base_branch_is_checked_against_the_projects_branches() {
        let (app, root) = app_with_branches().await;
        let post = |extra: Value| {
            let mut body = json!({"free": true, "title": "a", "project": "repo"});
            body.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            call(&app, "POST", "/api/v1/tasks", Some(body))
        };
        let (status, task) = post(json!({"base_branch": "dev"})).await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        let (status, body) = post(json!({"base_branch": "nope"})).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        // A request without one is today's: it creates the task as before.
        let (status, task) = post(json!({})).await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        let (status, _) = post(json!({"base_branch": ""})).await;
        assert_eq!(status, StatusCode::CREATED);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn the_view_is_set_at_creation_and_by_patch_in_any_state() {
        let (app, state) = app_with_project().await;
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "a", "project": "web"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["view"], "chat", "chat by default");
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "b", "project": "web", "view": "terminal"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["view"], "terminal");

        // Not a backlog task any more: the view still changes.
        let key = TaskKey::new("LIBRE-1");
        state
            .store
            .apply_event(&key, delilah_core::Event::Start, Utc::now())
            .await
            .unwrap();
        let mut rx = state.events.subscribe();
        let (status, task) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/LIBRE-1",
            Some(json!({"view": "terminal"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{task}");
        assert_eq!(task["view"], "terminal");
        assert_eq!(rx.try_recv().unwrap(), crate::events::Topic::Tasks);
        let stored = state.store.get_task(&key).await.unwrap().unwrap();
        assert_eq!(stored.view, delilah_core::TaskView::Terminal);

        for (method, uri, body) in [
            ("PATCH", "/api/v1/tasks/LIBRE-1", json!({"view": "split"})),
            (
                "POST",
                "/api/v1/tasks",
                json!({"free": true, "title": "c", "view": "x"}),
            ),
        ] {
            let (status, body) = call(&app, method, uri, Some(body)).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        }
    }

    #[tokio::test]
    async fn saves_backlog_tasks_without_starting_them() {
        let (app, state) = app_with_project().await;
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(
                json!({"free": true, "title": " Reintentos ", "project": "web", "notes": "con backoff", "in_checkout": false}),
            ),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["key"], "LIBRE-1");
        assert_eq!(task["title"], "Reintentos");
        assert_eq!(task["status"], json!({"type": "queued"}));
        assert_eq!(task["project"], "web");
        assert_eq!(task["notes"], "con backoff");
        assert_eq!(task["workflow"], "project", "follows the project");
        assert_eq!(task["in_checkout"], false, "it will work in a worktree");
        let key = TaskKey::new("LIBRE-1");
        assert!(state.store.workspace(&key).await.unwrap().is_none());
        assert!(
            state
                .store
                .primary_session("LIBRE-1")
                .await
                .unwrap()
                .is_none()
        );

        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "x", "project": "nope"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);

        let (status, task) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/LIBRE-1",
            Some(json!({"notes": "sin backoff", "in_checkout": true})),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{task}");
        assert_eq!(task["notes"], "sin backoff");
        assert_eq!(task["in_checkout"], true, "now in the checkout");
        assert_eq!(task["title"], "Reintentos");

        call(
            &app,
            "POST",
            "/api/v1/tasks/LIBRE-1/events",
            Some(json!({"type": "start"})),
        )
        .await;
        let (status, _) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/LIBRE-1",
            Some(json!({"notes": "y"})),
        )
        .await;
        assert_eq!(
            status,
            StatusCode::CONFLICT,
            "only backlog tasks can be edited"
        );
    }

    #[tokio::test]
    async fn the_title_alone_can_change_on_a_running_task() {
        let (app, _) = app_with_project().await;
        call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "x", "project": "web"})),
        )
        .await;
        call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/events",
            Some(json!({"type": "start"})),
        )
        .await;
        let (status, task) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"title": "  mine "})),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{task}");
        assert_eq!(task["title"], "mine");
        assert_eq!(task["title_source"], "manual");
        assert!(task["previous_title"].is_null());
        for body in [
            json!({"title": "z", "notes": "n"}),
            json!({"title": "z", "project": "web"}),
            json!({"title": "z", "workflow": "none"}),
            json!({"title": "z", "start_message": "haz esto"}),
            json!({"title": "z", "in_checkout": true}),
        ] {
            let (status, _) = call(&app, "PATCH", "/api/v1/tasks/PROJ-1", Some(body.clone())).await;
            assert_eq!(status, StatusCode::CONFLICT, "{body}");
        }
        let (status, _) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"title": " "})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn refuses_backlog_tasks_it_cannot_name_or_place() {
        let (app, _) = app_with_project().await;
        for body in [
            json!({"title": "x", "project": "web"}),
            json!({"key": "PROJ-1", "title": "  ", "project": "web"}),
        ] {
            let (status, _) = call(&app, "POST", "/api/v1/tasks", Some(body.clone())).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        }
        call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "x", "project": "web"})),
        )
        .await;
        let (status, _) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"project": "nope"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        let (status, _) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"title": " "})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn free_task_numbers_are_never_handed_out_twice() {
        let (app, state) = app_with_project().await;
        for _ in 0..2 {
            call(
                &app,
                "POST",
                "/api/v1/tasks",
                Some(json!({"free": true, "title": "idea", "project": "web"})),
            )
            .await;
        }
        state
            .store
            .delete_task(&TaskKey::new("LIBRE-2"))
            .await
            .unwrap();
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "otra", "project": "web"})),
        )
        .await;
        assert_eq!(task["key"], "LIBRE-3");
    }

    /// The pure constructor gives the values `POST /tasks` stores, for a normal task, a
    /// parent task and a subtask.
    #[tokio::test]
    async fn new_task_matches_post_tasks() {
        use delilah_core::hierarchy::TaskKind;
        let (app, state) = app_with_project().await;
        let ci = state
            .store
            .project("web")
            .await
            .unwrap()
            .settings
            .ci_autofix;
        let post = |body: Value| {
            let app = app.clone();
            async move {
                let (status, task) = call(&app, "POST", "/api/v1/tasks", Some(body)).await;
                assert_eq!(status, StatusCode::CREATED, "{task}");
                task
            }
        };
        let normal = post(json!({
            "key": "PROJ-1", "title": "Normal", "project": "web",
            "workflow": "project", "in_checkout": true, "model": null
        }))
        .await;
        let parent = post(json!({
            "key": "PROJ-2", "title": "Parent", "project": "web", "kind": "parent_task"
        }))
        .await;
        let sub = post(json!({
            "key": "PROJ-3", "title": "Sub", "parent_task": "PROJ-2", "workflow": "project"
        }))
        .await;

        let spec = |key: &str, kind, parent: Option<&str>| NewTaskSpec {
            key: TaskKey::new(key),
            title: key.into(),
            kind,
            parent_task: parent.map(TaskKey::new),
            project: Some("web".into()),
        };
        let defaults = Defaults {
            ci_autofix: resolve_ci_autofix(None, ci, false),
            in_checkout: Some(true),
            ..Defaults::default()
        };
        let n = super::new_task(spec("PROJ-1", TaskKind::Normal, None), &defaults);
        assert_eq!(n.workflow, normal["workflow"].as_str().unwrap());
        assert_eq!(n.saving_mode, normal["saving_mode"].as_bool().unwrap());
        assert_eq!(n.ci_autofix, normal["ci_autofix"].as_bool().unwrap());
        assert_eq!(json!(n.model), normal["model"]);
        assert_eq!(json!(n.in_checkout), normal["in_checkout"]);

        let parent_defaults = Defaults {
            workflow: "none".into(),
            ..Defaults::default()
        };
        let p = super::new_task(spec("PROJ-2", TaskKind::ParentTask, None), &parent_defaults);
        assert_eq!(p.workflow, parent["workflow"].as_str().unwrap());
        assert_eq!(p.saving_mode, parent["saving_mode"].as_bool().unwrap());
        assert_eq!(p.ci_autofix, parent["ci_autofix"].as_bool().unwrap());
        assert_eq!(json!(p.model), parent["model"]);
        assert_eq!(json!(p.in_checkout), parent["in_checkout"]);

        let s = super::new_task(spec("PROJ-3", TaskKind::Subtask, Some("PROJ-2")), &defaults);
        assert_eq!(s.workflow, sub["workflow"].as_str().unwrap());
        assert_eq!(s.saving_mode, sub["saving_mode"].as_bool().unwrap());
        assert_eq!(s.ci_autofix, sub["ci_autofix"].as_bool().unwrap());
        assert_eq!(json!(s.model), sub["model"]);
        assert_eq!(json!(s.in_checkout), sub["in_checkout"]);
        assert_eq!(s.parent_task, Some(TaskKey::new("PROJ-2")));
    }

    #[tokio::test]
    async fn creates_and_lists_tasks() {
        let app = app().await;
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "Card retries"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(task["status"], json!({"type": "queued"}));
        assert_eq!(task["workflow"], "project");

        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "Again"})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);

        let (status, list) = call(&app, "GET", "/api/v1/tasks", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(list.as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_task_is_created_in_chat_mode_only_when_asked() {
        let app = app().await;
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "Chat", "chat_mode": true})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(task["chat_mode"], true);
        assert_eq!(task["allowed_tools"], json!([]));
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-2", "title": "Plain"})),
        )
        .await;
        assert_eq!(task["chat_mode"], false);
        let (_, list) = call(&app, "GET", "/api/v1/tasks", None).await;
        assert!(
            list.as_array()
                .unwrap()
                .iter()
                .any(|t| t["chat_mode"] == true)
        );
    }

    #[tokio::test]
    async fn applies_events_and_reports_invalid_ones() {
        let app = app().await;
        call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"key": "PROJ-1", "title": "Card retries"})),
        )
        .await;

        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/events",
            Some(json!({"type": "start"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(task["status"]["type"], "preparing-workspace");

        let (status, body) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/events",
            Some(json!({"type": "agent-finished"})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert!(body["error"].as_str().unwrap().contains("agent-finished"));

        let (status, history) = call(&app, "GET", "/api/v1/tasks/PROJ-1/events", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(history[0]["event"], json!({"type": "start"}));
        assert_eq!(history.as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn setup_actions_are_refused_from_the_wrong_status() {
        let (app, state) = app_with_project().await;
        let key = TaskKey::new("PROJ-1");
        let mut task = Task::new(key.clone(), "T", "custom");
        task.project = Some("web".into());
        state.store.create_task(&task).await.unwrap();
        state.transition(&key, Event::Start).await.unwrap();
        for action in ["retry", "skip", "cancel"] {
            let (status, _) = call(
                &app,
                "POST",
                &format!("/api/v1/tasks/PROJ-1/setup/{action}"),
                None,
            )
            .await;
            assert_eq!(status, StatusCode::CONFLICT, "{action}");
        }
    }

    #[tokio::test]
    async fn unknown_tasks_are_not_found() {
        let app = app().await;
        let (status, _) = call(&app, "GET", "/api/v1/tasks/PROJ-404", None).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        let (status, _) = call(&app, "GET", "/api/v1/tasks/PROJ-404/events", None).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn saving_mode_on_a_task_and_its_handoff_actions() {
        let (app, state) = app_with_project().await;
        let key = TaskKey::new("PROJ-1");
        let mut t = Task::new(key.clone(), "t", "project");
        t.project = Some("web".into());
        t.saving_mode = true;
        state.store.create_task(&t).await.unwrap();
        let offered = delilah_core::Handoff {
            to: delilah_core::Step::Implement,
            stage: delilah_core::HandoffStage::Offered,
            error: None,
        };
        state.store.set_handoff(&key, Some(&offered)).await.unwrap();
        let uri = "/api/v1/tasks/PROJ-1/handoff";

        let (status, _) = call(&app, "POST", uri, Some(json!({"action": "retry"}))).await;
        assert_eq!(status, StatusCode::CONFLICT, "retry needs a failed handoff");
        let (status, _) = call(&app, "POST", uri, Some(json!({"action": "dance"}))).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks/NOPE-1/handoff",
            Some(json!({"action": "decline"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);

        let (status, task) = call(&app, "POST", uri, Some(json!({"action": "decline"}))).await;
        assert_eq!(status, StatusCode::OK, "{task}");
        assert_eq!(task["saving_mode"], false);
        assert!(task["handoff"].is_null());
        let (status, _) = call(&app, "POST", uri, Some(json!({"action": "decline"}))).await;
        assert_eq!(status, StatusCode::CONFLICT, "nothing left to decline");

        // The saving-mode route: on keeps a handoff, off clears it.
        let uri = "/api/v1/tasks/PROJ-1/saving-mode";
        let (status, task) = call(&app, "POST", uri, Some(json!({"on": true}))).await;
        assert_eq!(
            (status, &task["saving_mode"]),
            (StatusCode::OK, &json!(true))
        );
        state.store.set_handoff(&key, Some(&offered)).await.unwrap();
        let (_, task) = call(&app, "POST", uri, Some(json!({"on": false}))).await;
        assert_eq!(task["saving_mode"], false);
        assert!(task["handoff"].is_null());
        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks/NOPE-1/saving-mode",
            Some(json!({"on": true})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn saving_mode_is_refused_on_a_task_that_is_not_phased() {
        let (app, state) = app_with_project().await;
        // A task on its own message, in the phased project; and one with no project.
        let mut own = Task::new(TaskKey::new("PROJ-1"), "t", "prompt");
        own.project = Some("web".into());
        own.start_message = Some("/fix {ticket}".into());
        state.store.create_task(&own).await.unwrap();
        state
            .store
            .create_task(&Task::new(TaskKey::new("PROJ-2"), "t", "project"))
            .await
            .unwrap();
        for key in ["PROJ-1", "PROJ-2"] {
            let uri = format!("/api/v1/tasks/{key}/saving-mode");
            let (status, body) = call(&app, "POST", &uri, Some(json!({"on": true}))).await;
            assert_eq!(status, StatusCode::CONFLICT, "{key}: {body}");
            let uri = format!("/api/v1/tasks/{key}");
            let (status, _) = call(&app, "PATCH", &uri, Some(json!({"saving_mode": true}))).await;
            assert_eq!(status, StatusCode::CONFLICT, "{key}");
        }
        // Moving to `none` and asking for saving mode at once is refused, and nothing is written.
        let (status, _) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"workflow": "none", "saving_mode": true})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        let task = state
            .store
            .get_task(&TaskKey::new("PROJ-1"))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            (task.workflow.as_str(), task.saving_mode),
            ("prompt", false)
        );
        // Back to the project's phased workflow: allowed.
        let (status, task) = call(
            &app,
            "PATCH",
            "/api/v1/tasks/PROJ-1",
            Some(json!({"workflow": "project", "saving_mode": true})),
        )
        .await;
        assert_eq!(
            (status, &task["saving_mode"]),
            (StatusCode::OK, &json!(true))
        );
    }

    #[tokio::test]
    async fn a_backlog_task_takes_saving_mode_from_the_request_or_the_preference() {
        let (app, state) = app_with_project().await;
        let new = |extra: Value| {
            let mut body = json!({"free": true, "title": "T", "project": "web"});
            body.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            body
        };
        let (_, task) = call(&app, "POST", "/api/v1/tasks", Some(new(json!({})))).await;
        assert_eq!(task["saving_mode"], false);
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new(json!({"saving_mode": true}))),
        )
        .await;
        assert_eq!(task["saving_mode"], true);
        let key = task["key"].as_str().unwrap().to_string();

        let uri = format!("/api/v1/tasks/{key}");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"title": "U"}))).await;
        assert_eq!(task["saving_mode"], true, "left out, it stays");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"saving_mode": false}))).await;
        assert_eq!(task["saving_mode"], false);
        let stored = state
            .store
            .get_task(&TaskKey::new(&key))
            .await
            .unwrap()
            .unwrap();
        assert!(!stored.saving_mode);

        state
            .store
            .set_setting("pref:saving-mode", &json!(true))
            .await
            .unwrap();
        let (_, task) = call(&app, "POST", "/api/v1/tasks", Some(new(json!({})))).await;
        assert_eq!(task["saving_mode"], true, "the preference is the default");
    }

    #[test]
    fn resolve_ci_autofix_follows_the_explicit_value_then_the_default() {
        use delilah_core::AutofixDefault::{Always, Autopilot, Off};
        // (explicit, default, autopilot, expected)
        let table = [
            (None, Always, false, true),
            (None, Always, true, true),
            (None, Autopilot, true, true),
            (None, Autopilot, false, false),
            (None, Off, true, false),
            (None, Off, false, false),
            (Some(true), Off, false, true),
            (Some(false), Always, true, false),
            (Some(false), Autopilot, true, false),
        ];
        for (explicit, default, autopilot, want) in table {
            assert_eq!(
                resolve_ci_autofix(explicit, default, autopilot),
                want,
                "{explicit:?} {default:?} autopilot={autopilot}"
            );
        }
    }

    #[tokio::test]
    async fn a_new_task_takes_ci_autofix_from_the_project_default_or_the_request() {
        use delilah_core::AutofixDefault;
        let (app, state) = app_with_project().await;
        for (name, default) in [
            ("always", AutofixDefault::Always),
            ("off", AutofixDefault::Off),
        ] {
            state
                .store
                .create_project(&delilah_core::Project {
                    name: name.into(),
                    path: format!("/w/{name}").into(),
                    kind: delilah_core::ProjectKind::Repo,
                    workflow: "custom".into(),
                    settings: delilah_core::ProjectSettings {
                        ci_autofix: default,
                        ..crate::autopilot::feature_settings()
                    },
                    preview_command: None,
                })
                .await
                .unwrap();
        }
        let create = |project: &'static str, extra: Value| {
            let app = app.clone();
            async move {
                let mut body =
                    json!({"free": true, "title": "T", "project": project, "workflow": "feature"});
                body.as_object_mut()
                    .unwrap()
                    .extend(extra.as_object().unwrap().clone());
                let (status, task) = call(&app, "POST", "/api/v1/tasks", Some(body)).await;
                assert_eq!(status, StatusCode::CREATED);
                task["ci_autofix"].as_bool().unwrap()
            }
        };
        // "web" has the default (autopilot): on iff autopilot.
        assert!(!create("web", json!({})).await);
        assert!(create("web", json!({"autopilot": true})).await);
        assert!(!create("web", json!({"autopilot": true, "ci_autofix": false})).await);
        assert!(create("web", json!({"ci_autofix": true})).await);
        assert!(create("always", json!({})).await);
        assert!(!create("always", json!({"ci_autofix": false})).await);
        assert!(!create("off", json!({"autopilot": true})).await);
        assert!(create("off", json!({"ci_autofix": true})).await);
    }

    #[tokio::test]
    async fn patch_sets_ci_autofix_and_absent_leaves_it() {
        let (app, _state) = app_with_project().await;
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "project": "web", "workflow": "feature"})),
        )
        .await;
        assert_eq!(task["ci_autofix"], false);
        let uri = format!("/api/v1/tasks/{}", task["key"].as_str().unwrap());
        let (status, task) = call(&app, "PATCH", &uri, Some(json!({"ci_autofix": true}))).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(task["ci_autofix"], true);
        // Turning autopilot on later, or editing something else, doesn't re-resolve it.
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"notes": "n"}))).await;
        assert_eq!(task["ci_autofix"], true);
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"ci_autofix": false}))).await;
        assert_eq!(task["ci_autofix"], false);
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"autopilot": true}))).await;
        assert_eq!(task["ci_autofix"], false);
    }

    #[tokio::test]
    async fn a_task_takes_a_model_and_patch_null_clears_it() {
        let (app, _state) = app_with_project().await;
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "project": "web", "model": "haiku"})),
        )
        .await;
        assert_eq!(task["model"], "haiku");
        let uri = format!("/api/v1/tasks/{}", task["key"].as_str().unwrap());
        // Absent leaves it; `null` clears it.
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"notes": "n"}))).await;
        assert_eq!(task["model"], "haiku");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"model": "opusplan"}))).await;
        assert_eq!(task["model"], "opusplan");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"model": null}))).await;
        assert_eq!(task["model"], Value::Null);
    }

    #[tokio::test]
    async fn the_model_suggestion_is_a_409_while_its_preference_is_off() {
        let (app, _state) = app_with_project().await;
        let (status, body) = call(
            &app,
            "POST",
            "/api/v1/model-suggestion",
            Some(json!({"title": "T"})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body["reason"], "suggestion-off");
    }

    #[tokio::test]
    async fn a_backlog_task_takes_autopilot_and_it_forces_saving_mode() {
        let (app, _state) = app_with_project().await;
        let new = |extra: Value| {
            let mut body =
                json!({"free": true, "title": "T", "project": "web", "workflow": "project"});
            body.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            body
        };
        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new(json!({"autopilot": true, "saving_mode": false}))),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new(json!({"autopilot": true}))),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(task["saving_mode"], true);
        assert_eq!(task["autopilot"]["state"], "running");

        let (_, plain) = call(&app, "POST", "/api/v1/tasks", Some(new(json!({})))).await;
        assert!(plain["autopilot"].is_null());
        let uri = format!("/api/v1/tasks/{}", plain["key"].as_str().unwrap());
        let (status, _) = call(
            &app,
            "PATCH",
            &uri,
            Some(json!({"autopilot": true, "saving_mode": false})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"autopilot": true}))).await;
        assert_eq!(task["saving_mode"], true);
        assert_eq!(task["autopilot"]["state"], "running");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"title": "U"}))).await;
        assert_eq!(task["autopilot"]["state"], "running", "left out, it stays");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"autopilot": false}))).await;
        assert!(task["autopilot"].is_null());
        assert_eq!(task["saving_mode"], true, "off keeps saving mode");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"autopilot": true}))).await;
        assert!(task["autopilot"].is_object());
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"saving_mode": false}))).await;
        assert!(task["autopilot"].is_null(), "saving mode off clears it");
    }

    #[tokio::test]
    async fn the_old_feature_name_is_stored_as_project_and_keeps_autopilot() {
        let (app, state) = app_with_project().await;
        let mut project = state.store.project("web").await.unwrap();
        project.workflow = "feature".into();
        state.store.update_project("web", &project).await.unwrap();
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "project": "web"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["workflow"], "project");
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "project": "web", "workflow": "feature", "autopilot": true})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["workflow"], "project");
        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "workflow": "bogus"})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    fn new_task(extra: Value) -> Value {
        let mut b = json!({"free": true, "title": "Rate limit", "project": "web"});
        b.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        b
    }

    #[tokio::test]
    async fn a_task_can_start_with_a_message_of_its_own() {
        let (app, _state) = app_with_project().await;
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(
                json!({"workflow": "prompt", "prompt": "Investiga {title}", "saving_mode": true}),
            )),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{task}");
        assert_eq!(task["workflow"], "prompt");
        assert_eq!(task["start_message"], "Investiga {title}");
        assert_eq!(task["saving_mode"], false, "not phased");
        // A prompt alone implies the workflow.
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(json!({"prompt": "haz esto"}))),
        )
        .await;
        assert_eq!(task["workflow"], "prompt");
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(json!({"workflow": "none", "prompt": "ignored"}))),
        )
        .await;
        assert_eq!(task["workflow"], "none");
        assert!(task["start_message"].is_null());
        assert_eq!(task["saving_mode"], false);
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(
                json!({"workflow": "feature", "saving_mode": true}),
            )),
        )
        .await;
        assert_eq!(task["workflow"], "project");
        assert!(task["start_message"].is_null());
        assert_eq!(task["saving_mode"], true, "the phased project keeps it");
        // A `prompt` start without a message is refused, absent or blank.
        for body in [
            json!({"workflow": "prompt"}),
            json!({"workflow": "prompt", "prompt": "  "}),
        ] {
            let (status, err) = call(&app, "POST", "/api/v1/tasks", Some(new_task(body))).await;
            assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{err}");
            assert_eq!(err["fields"][0]["field"], "prompt");
            assert_eq!(err["fields"][0]["code"], "workflow.blank");
        }
    }

    #[tokio::test]
    async fn a_task_with_an_unknown_workflow_or_a_bad_template_is_refused() {
        let (app, state) = app_with_project().await;
        let (status, _) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(json!({"workflow": "bugfix"}))),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, err) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(
                json!({"workflow": "prompt", "prompt": "haz {foo}"}),
            )),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{err}");
        assert_eq!(err["fields"][0]["field"], "prompt");
        assert_eq!(err["fields"][0]["code"], "workflow.unknown_placeholder");
        assert!(state.store.list_tasks().await.unwrap().is_empty());
        // Autopilot on a task that is not phased is still the 409.
        let (status, err) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(new_task(json!({"workflow": "none", "autopilot": true}))),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(err["reason"], "not-spec-workflow");
    }

    #[tokio::test]
    async fn a_run_with_a_bad_prompt_template_is_refused() {
        let (app, _state) = app_with_project().await;
        let (status, err) = call(
            &app,
            "POST",
            "/api/v1/runs",
            Some(json!({"key": "PROJ-1", "title": "x", "project": "web", "prompt": "haz {foo}"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{err}");
        assert_eq!(err["fields"][0]["field"], "prompt");
        assert_eq!(err["fields"][0]["code"], "workflow.unknown_placeholder");
    }

    #[tokio::test]
    async fn patching_a_backlog_task_edits_its_start_all_or_nothing() {
        let (app, _state) = app_with_project().await;
        let (_, task) = call(&app, "POST", "/api/v1/tasks", Some(new_task(json!({})))).await;
        let uri = format!("/api/v1/tasks/{}", task["key"].as_str().unwrap());
        let (status, task) = call(
            &app,
            "PATCH",
            &uri,
            Some(json!({"workflow": "prompt", "start_message": "Investiga {title}"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{task}");
        assert_eq!(task["workflow"], "prompt");
        assert_eq!(task["start_message"], "Investiga {title}");
        // A bad message changes nothing, not even the workflow sent with it.
        let (status, err) = call(
            &app,
            "PATCH",
            &uri,
            Some(json!({"workflow": "none", "title": "Other", "start_message": "{foo}"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{err}");
        assert_eq!(err["fields"][0]["field"], "start_message");
        let (_, got) = call(&app, "GET", &uri, None).await;
        assert_eq!(got["workflow"], "prompt");
        assert_eq!(got["title"], "Rate limit");
        assert_eq!(got["start_message"], "Investiga {title}");
        // `prompt` needs a message.
        let (status, err) = call(&app, "PATCH", &uri, Some(json!({"start_message": "  "}))).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{err}");
        assert_eq!(err["fields"][0]["code"], "workflow.blank");
        // The old name is normalised; leaving `prompt` clears the message.
        let (_, got) = call(&app, "PATCH", &uri, Some(json!({"workflow": "feature"}))).await;
        assert_eq!(got["workflow"], "project");
        assert!(got["start_message"].is_null());
        // Not phased afterwards: autopilot is refused and nothing is written.
        let (status, err) = call(
            &app,
            "PATCH",
            &uri,
            Some(json!({"workflow": "none", "autopilot": true})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(err["reason"], "not-spec-workflow");
        let (_, got) = call(&app, "GET", &uri, None).await;
        assert_eq!(got["workflow"], "project");
        let (status, _) = call(&app, "PATCH", &uri, Some(json!({"workflow": "bogus"}))).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn autopilot_is_for_the_spec_workflow_only() {
        let (app, _state) = app_with_project().await;
        let body = |extra: Value| {
            let mut b = json!({"free": true, "title": "T", "project": "web"});
            b.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            b
        };
        let (status, err) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(body(
                json!({"autopilot": true, "workflow": "prompt", "prompt": "hi"}),
            )),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(err["reason"], "not-spec-workflow");
        let (_, plain) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(body(json!({"workflow": "prompt", "prompt": "hi"}))),
        )
        .await;
        let uri = format!("/api/v1/tasks/{}", plain["key"].as_str().unwrap());
        let (status, err) = call(&app, "PATCH", &uri, Some(json!({"autopilot": true}))).await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(err["reason"], "not-spec-workflow");
        let (status, _) = call(&app, "PATCH", &uri, Some(json!({"autopilot": false}))).await;
        assert_eq!(status, StatusCode::OK, "off is always fine");
    }

    #[tokio::test]
    async fn patching_autopilot_on_keeps_a_paused_one() {
        let (app, state) = app_with_project().await;
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks",
            Some(json!({"free": true, "title": "T", "project": "web", "workflow": "project", "autopilot": true})),
        )
        .await;
        let key = TaskKey::new(task["key"].as_str().unwrap());
        let mut paused = crate::autopilot::fresh();
        paused.state = delilah_core::AutopilotState::Paused;
        state
            .store
            .set_autopilot(&key, Some(&paused))
            .await
            .unwrap();
        let uri = format!("/api/v1/tasks/{key}");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"autopilot": true}))).await;
        assert_eq!(task["autopilot"]["state"], "paused");
    }

    #[tokio::test]
    async fn the_autopilot_route_refuses_tasks_without_saving_mode() {
        let (app, state) = app_with_project().await;
        let key = TaskKey::new("PROJ-1");
        state
            .store
            .create_task(&Task::new(key, "t", "prompt"))
            .await
            .unwrap();
        let (status, body) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/autopilot",
            Some(json!({"action": "on"})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body["reason"], "not-spec-workflow");
    }

    #[tokio::test]
    async fn saving_mode_off_clears_autopilot_through_the_route() {
        let (app, state) = app_with_project().await;
        let key = TaskKey::new("PROJ-1");
        let mut t = Task::new(key.clone(), "t", "project");
        t.project = Some("web".into());
        state.store.create_task(&t).await.unwrap();
        let (status, task) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/autopilot",
            Some(json!({"action": "on"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(task["autopilot"]["state"], "running");
        assert_eq!(task["saving_mode"], true);
        let (_, task) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/saving-mode",
            Some(json!({"on": false})),
        )
        .await;
        assert!(task["autopilot"].is_null());
        assert_eq!(task["saving_mode"], false);
    }

    #[tokio::test]
    async fn patching_saving_mode_off_clears_a_pending_handoff() {
        let (app, state) = app_with_project().await;
        let body = json!({"free": true, "title": "T", "project": "web", "saving_mode": true});
        let (_, task) = call(&app, "POST", "/api/v1/tasks", Some(body)).await;
        let key = TaskKey::new(task["key"].as_str().unwrap());
        let offered = delilah_core::Handoff {
            to: delilah_core::Step::Implement,
            stage: delilah_core::HandoffStage::Offered,
            error: None,
        };
        state.store.set_handoff(&key, Some(&offered)).await.unwrap();
        let uri = format!("/api/v1/tasks/{key}");
        let (_, task) = call(&app, "PATCH", &uri, Some(json!({"saving_mode": false}))).await;
        assert_eq!(task["saving_mode"], false);
        assert!(task["handoff"].is_null());
        let stored = state.store.get_task(&key).await.unwrap().unwrap();
        assert!(stored.handoff.is_none());
    }
}

#[cfg(test)]
mod cors_tests {
    use axum::body::Body;
    use axum::http::Request;
    use tower::ServiceExt;

    use super::*;

    async fn preflight(origin: &str) -> Option<String> {
        preflight_with(origin, None).await
    }

    async fn preflight_with(origin: &str, ui_origin: Option<&str>) -> Option<String> {
        let config = crate::config::Config {
            home: std::env::temp_dir(),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: ui_origin.map(str::to_string),
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let app = router(AppState::new(Store::in_memory().await.unwrap(), config));
        let req = Request::builder()
            .method("OPTIONS")
            .uri("/api/v1/runs")
            .header("origin", origin)
            .header("access-control-request-method", "POST")
            .header("access-control-request-headers", "content-type")
            .body(Body::empty())
            .unwrap();
        let res = app.oneshot(req).await.unwrap();
        res.headers()
            .get("access-control-allow-origin")
            .map(|v| v.to_str().unwrap().to_string())
    }

    #[tokio::test]
    async fn only_the_desktop_app_may_call_from_a_browser() {
        assert_eq!(
            preflight("tauri://localhost").await.as_deref(),
            Some("tauri://localhost")
        );
        assert_eq!(
            preflight("http://localhost:1420").await.as_deref(),
            Some("http://localhost:1420")
        );
        assert_eq!(preflight("https://evil.example").await, None);
        assert_eq!(preflight("http://localhost:1520").await, None);
    }

    #[tokio::test]
    async fn a_preview_daemon_also_lets_its_own_ui_in() {
        let ui = "http://localhost:1520";
        assert_eq!(preflight_with(ui, Some(ui)).await.as_deref(), Some(ui));
        assert_eq!(
            preflight_with("http://localhost:1521", Some(ui)).await,
            None
        );
    }

    async fn status(method: &str, uri: &str, headers: &[(&str, &str)]) -> StatusCode {
        let config = crate::config::Config {
            home: std::env::temp_dir(),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let app = router(AppState::new(Store::in_memory().await.unwrap(), config));
        let mut req = Request::builder().method(method).uri(uri);
        for (name, value) in headers {
            req = req.header(*name, *value);
        }
        app.oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap()
            .status()
    }

    #[tokio::test]
    async fn other_origins_cannot_post_or_open_websockets() {
        // A form POST with no body needs no preflight: it must still be refused.
        let evil = [
            ("origin", "https://evil.example"),
            ("host", "127.0.0.1:7420"),
        ];
        assert_eq!(
            status("POST", "/api/v1/tasks/PROJ-1/done", &evil).await,
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            status("GET", "/api/v1/tasks/PROJ-1/terminal", &evil).await,
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            status("GET", "/api/v1/tasks", &[("origin", "null")]).await,
            StatusCode::FORBIDDEN
        );
        // The app, and tools that send no Origin, get through.
        let app = [("origin", "tauri://localhost"), ("host", "127.0.0.1:7420")];
        assert_eq!(status("GET", "/api/v1/tasks", &app).await, StatusCode::OK);
        assert_eq!(
            status("GET", "/api/v1/tasks", &[("host", "localhost:7420")]).await,
            StatusCode::OK
        );
    }

    #[tokio::test]
    async fn rebound_host_names_are_refused() {
        for host in [
            "evil.example:7420",
            "evil.example",
            "127.0.0.1.evil.example:7420",
        ] {
            assert_eq!(
                status("GET", "/api/v1/tasks", &[("host", host)]).await,
                StatusCode::FORBIDDEN,
                "{host}"
            );
        }
        for host in ["127.0.0.1:7420", "localhost", "[::1]:7420", "127.0.0.1"] {
            assert_eq!(
                status("GET", "/api/v1/tasks", &[("host", host)]).await,
                StatusCode::OK,
                "{host}"
            );
        }
    }

    // --- 018: caller classifier ---

    const TAILNET: &str = "mac.tail1.ts.net";

    async fn remote_state(enabled: bool) -> (AppState, Router) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-api-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        state.set_mobile_config(crate::auth::caller::MobileConfig {
            enabled,
            tailnet_host: Some(TAILNET.into()),
        });
        let app = router(state.clone());
        (state, app)
    }

    async fn status_of(
        app: &Router,
        method: &str,
        uri: &str,
        headers: &[(&str, &str)],
    ) -> StatusCode {
        let mut req = Request::builder().method(method).uri(uri);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        app.clone()
            .oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap()
            .status()
    }

    fn bearer(token: &str) -> String {
        format!("Bearer {token}")
    }

    /// SC-002: with mobile off, the guard answers every `refusal()` case as it did.
    #[tokio::test]
    async fn mobile_off_keeps_every_refusal_case() {
        let (_, app) = remote_state(false).await;
        let cases: &[(&[(&str, &str)], StatusCode)] = &[
            (&[], StatusCode::OK),
            (&[("host", "127.0.0.1:7420")], StatusCode::OK),
            (&[("host", "localhost")], StatusCode::OK),
            (&[("host", "[::1]:7420")], StatusCode::OK),
            (&[("host", "evil.example")], StatusCode::FORBIDDEN),
            (&[("host", "127.0.0.1.evil.example")], StatusCode::FORBIDDEN),
            (&[("host", TAILNET)], StatusCode::FORBIDDEN),
            (&[("origin", "tauri://localhost")], StatusCode::OK),
            (&[("origin", "http://localhost:1420")], StatusCode::OK),
            (&[("origin", "https://evil.example")], StatusCode::FORBIDDEN),
            (&[("origin", "null")], StatusCode::FORBIDDEN),
            (
                &[
                    ("origin", "https://mac.tail1.ts.net"),
                    ("host", "127.0.0.1"),
                ],
                StatusCode::FORBIDDEN,
            ),
            (
                &[("origin", "https://mac.tail1.ts.net"), ("host", TAILNET)],
                StatusCode::FORBIDDEN,
            ),
        ];
        for (headers, want) in cases {
            assert_eq!(
                status_of(&app, "GET", "/api/v1/health", headers).await,
                *want,
                "{headers:?}"
            );
        }
        // A token means nothing with the switch off.
        let (state, app) = remote_state(false).await;
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = bearer(&token);
        let h = [("host", TAILNET), ("authorization", auth.as_str())];
        assert_eq!(
            status_of(&app, "GET", "/api/v1/health", &h).await,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn a_proxy_marker_makes_a_request_never_local() {
        for on in [false, true] {
            let (_, app) = remote_state(on).await;
            for marker in [
                "x-forwarded-for",
                "x-forwarded-host",
                "forwarded",
                "tailscale-user-login",
                "tailscale-user-name",
                "tailscale-user-profile-pic",
            ] {
                for host in ["127.0.0.1:7420", "localhost", "[::1]"] {
                    let s = status_of(
                        &app,
                        "GET",
                        "/api/v1/tasks",
                        &[("host", host), (marker, "x")],
                    )
                    .await;
                    assert!(
                        s == StatusCode::FORBIDDEN || s == StatusCode::UNAUTHORIZED,
                        "{marker} {host} on={on}: {s}"
                    );
                }
                // No Host at all, through a proxy: not local either.
                let s = status_of(&app, "GET", "/api/v1/tasks", &[(marker, "x")]).await;
                assert_eq!(s, StatusCode::FORBIDDEN, "{marker}");
            }
        }
    }

    #[tokio::test]
    async fn the_tailnet_host_needs_a_valid_device_token() {
        let (state, app) = remote_state(true).await;
        let (device, token) = state.devices.create("phone", "en").await.unwrap();
        let uri = "/api/v1/health";
        assert_eq!(
            status_of(&app, "GET", uri, &[("host", TAILNET)]).await,
            StatusCode::UNAUTHORIZED
        );
        let bad = bearer("dlh_nope");
        assert_eq!(
            status_of(
                &app,
                "GET",
                uri,
                &[("host", TAILNET), ("authorization", &bad)]
            )
            .await,
            StatusCode::UNAUTHORIZED
        );
        let good = bearer(&token);
        let ok = [("host", TAILNET), ("authorization", good.as_str())];
        assert_eq!(status_of(&app, "GET", uri, &ok).await, StatusCode::OK);
        // Through the proxy, with its markers and the port.
        let proxied = [
            ("host", "mac.tail1.ts.net:8443"),
            ("authorization", good.as_str()),
            ("x-forwarded-for", "100.64.0.2"),
            ("tailscale-user-login", "me@example.com"),
        ];
        assert_eq!(status_of(&app, "GET", uri, &proxied).await, StatusCode::OK);
        // On a socket the token rides in the subprotocol.
        let sub = format!("delilah.v1, {token}");
        let ws = [("host", TAILNET), ("sec-websocket-protocol", sub.as_str())];
        assert_eq!(status_of(&app, "GET", uri, &ws).await, StatusCode::OK);
        // Revoked: the next call is 401.
        assert!(state.devices.revoke(&device.id).await.unwrap());
        assert_eq!(
            status_of(&app, "GET", uri, &ok).await,
            StatusCode::UNAUTHORIZED
        );
        // Turning the switch off cuts it at once.
        let (state, app) = remote_state(true).await;
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = bearer(&token);
        let ok = [("host", TAILNET), ("authorization", auth.as_str())];
        assert_eq!(status_of(&app, "GET", uri, &ok).await, StatusCode::OK);
        state.set_mobile_config(Default::default());
        assert_eq!(
            status_of(&app, "GET", uri, &ok).await,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn a_foreign_origin_with_the_tailnet_host_is_refused() {
        let (state, app) = remote_state(true).await;
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = bearer(&token);
        let h = |origin: &'static str| {
            vec![
                ("host", TAILNET),
                ("authorization", auth.as_str()),
                ("origin", origin),
            ]
        };
        let uri = "/api/v1/health";
        for origin in [
            "https://evil.example",
            "null",
            "tauri://localhost",
            "https://mac.tail1.ts.net@evil.example",
        ] {
            assert_eq!(
                status_of(&app, "GET", uri, &h(origin)).await,
                StatusCode::FORBIDDEN,
                "{origin}"
            );
        }
        for origin in ["https://mac.tail1.ts.net", "http://mac.tail1.ts.net:7501"] {
            assert_eq!(
                status_of(&app, "GET", uri, &h(origin)).await,
                StatusCode::OK,
                "{origin}"
            );
        }
    }

    #[tokio::test]
    async fn a_device_is_refused_what_is_destructive_or_unclassified() {
        let (state, app) = remote_state(true).await;
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = bearer(&token);
        let h = [("host", TAILNET), ("authorization", auth.as_str())];
        for (m, uri) in [
            ("DELETE", "/api/v1/tasks/PROJ-1"),
            ("POST", "/hooks/claude"),
            ("PUT", "/api/v1/preferences/lang"),
            ("POST", "/api/v1/projects"),
            ("GET", "/api/v1/no-such-route"),
            ("TRACE", "/api/v1/tasks"),
        ] {
            assert_eq!(
                status_of(&app, m, uri, &h).await,
                StatusCode::FORBIDDEN,
                "{m} {uri}"
            );
        }
        // A read route is served, an answer route reaches its handler (404: no such ask).
        assert_eq!(
            status_of(&app, "GET", "/api/v1/tasks", &h).await,
            StatusCode::OK
        );
        let s = status_of(&app, "POST", "/api/v1/asks/nope/release", &h).await;
        assert_ne!(s, StatusCode::FORBIDDEN);
        // Local callers keep their 404 for an unknown path and are not classed.
        assert_eq!(
            status_of(&app, "GET", "/api/v1/no-such-route", &[]).await,
            StatusCode::NOT_FOUND
        );
        assert_ne!(
            status_of(&app, "DELETE", "/api/v1/tasks/PROJ-1", &[]).await,
            StatusCode::FORBIDDEN
        );
    }

    /// Every GET row in the table is reachable by a device, so the table's patterns
    /// are the ones axum matches.
    #[tokio::test]
    async fn every_read_row_matches_a_real_route() {
        use crate::auth::class::{CLASSES, Class};
        let (state, app) = remote_state(true).await;
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = bearer(&token);
        let h = [("host", TAILNET), ("authorization", auth.as_str())];
        for (m, p, c) in CLASSES {
            let uri = fill(p);
            let s = status_of(&app, m, &uri, &h).await;
            match c {
                Class::DestructiveConfig => assert_eq!(s, StatusCode::FORBIDDEN, "{m} {p}"),
                Class::Read if *m == "GET" => {
                    assert_ne!(s, StatusCode::FORBIDDEN, "{m} {p}");
                    assert_ne!(s, StatusCode::UNAUTHORIZED, "{m} {p}");
                }
                _ => {}
            }
        }
    }

    fn fill(pattern: &str) -> String {
        pattern
            .split('/')
            .map(|seg| if seg.starts_with('{') { "x" } else { seg })
            .collect::<Vec<_>>()
            .join("/")
    }
}
