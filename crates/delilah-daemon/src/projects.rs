//! `GET/POST /api/v1/projects`.

use std::path::PathBuf;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use delilah_agents::{oneshot, suggest};
use delilah_core::{FieldError, Project, ProjectKind, ProjectSettings};
use serde::Deserialize;

use crate::api::ApiError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct NewProject {
    pub path: PathBuf,
    pub kind: ProjectKind,
    /// Defaults to the repo's folder name.
    pub name: Option<String>,
    #[serde(default = "default_workflow")]
    pub workflow: String,
}

fn default_workflow() -> String {
    delilah_core::workflow::TaskWorkflow::Project
        .as_str()
        .into()
}

/// `feature` is the old name of `project`; anything unknown is refused.
fn normalise(w: &str) -> Result<String, ApiError> {
    Ok(crate::api::normalise_workflow(w)?.as_str().into())
}

pub async fn list_projects(State(app): State<AppState>) -> Result<Json<Vec<Project>>, ApiError> {
    Ok(Json(app.store.list_projects().await?))
}

pub async fn add_project(
    State(app): State<AppState>,
    Json(new): Json<NewProject>,
) -> Result<(StatusCode, Json<Project>), ApiError> {
    let root = checked_root(new.path.clone(), new.kind).await?;

    let name = match new.name {
        Some(name) => name,
        None => root
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| ApiError::bad_request("give the project a --name"))?,
    };
    let project = Project {
        name,
        path: root,
        kind: new.kind,
        workflow: normalise(&new.workflow)?,
        settings: Default::default(),
        preview_command: None,
    };
    app.store.create_project(&project).await?;
    app.emit(crate::events::Topic::Projects);
    Ok((StatusCode::CREATED, Json(project)))
}

/// What can change in a project: everything but its history.
#[derive(Debug, Deserialize)]
pub struct ProjectChange {
    pub name: Option<String>,
    pub path: Option<PathBuf>,
    pub kind: Option<ProjectKind>,
    pub workflow: Option<String>,
    /// Absent keeps the command; `null` or `""` clears it; text sets it.
    #[serde(default, deserialize_with = "present")]
    pub preview_command: Option<Option<String>>,
}

/// Tells a field that is absent (`None`) from one that is `null` (`Some(None)`).
fn present<'de, D>(de: D) -> Result<Option<Option<String>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    <Option<String> as Deserialize>::deserialize(de).map(Some)
}

/// `PATCH /api/v1/projects/{name}`
pub async fn update_project(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
    Json(change): Json<ProjectChange>,
) -> Result<Json<Project>, ApiError> {
    let old = app.store.project(&name).await?;
    let mut project = old.clone();
    if let Some(new_name) = change
        .name
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty())
    {
        project.name = new_name;
    }
    if let Some(workflow) = change.workflow.filter(|w| !w.trim().is_empty()) {
        project.workflow = normalise(&workflow)?;
    }
    if let Some(kind) = change.kind {
        project.kind = kind;
    }
    if let Some(path) = change.path {
        project.path = path;
    }
    if project.path != old.path
        && let Some((task, false)) = app.store.checkout_user(&old.path).await?
    {
        return Err(ApiError::conflict(format!(
            "{task} is working in this checkout: archive it before moving the project"
        )));
    }
    if project.path != old.path || project.kind != old.kind {
        project.path = checked_root(project.path.clone(), project.kind).await?;
    }
    // A repo project has no submodules, so rules left from when it was a parent go.
    let clear_rules =
        project.kind == ProjectKind::Repo && project.settings.submodules != Default::default();
    if clear_rules {
        project.settings.submodules = Default::default();
    }
    app.store.update_project(&name, &project).await?;
    if clear_rules {
        app.store
            .set_project_settings(&project.name, &project.settings)
            .await?;
    }
    if let Some(command) = &change.preview_command {
        let command = command.as_deref().map(str::trim).filter(|c| !c.is_empty());
        app.store
            .set_preview_command(&project.name, command)
            .await?;
        project.preview_command = command.map(str::to_string);
    }
    app.emit(crate::events::Topic::Projects);
    app.emit(crate::events::Topic::Tasks);
    app.emit(crate::events::Topic::Sessions);
    Ok(Json(project))
}

/// `PUT /api/v1/projects/{name}/settings`: replaces the project's settings, or says
/// which fields are wrong and saves nothing.
pub async fn update_settings(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
    body: axum::body::Bytes,
) -> Result<Json<Project>, ApiError> {
    let mut project = app.store.project(&name).await?;
    let lang = app.lang();
    let mut settings: ProjectSettings = serde_json::from_slice(&body).map_err(|e| {
        let text = e.to_string();
        // serde names the offending key between backticks: "unknown field `x`, ..."
        // A `ci_autofix` that is not off, autopilot or always (of any JSON type).
        let bad_autofix = serde_json::from_slice::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| v.get("ci_autofix").cloned())
            .is_some_and(|v| !matches!(v.as_str(), Some("off" | "autopilot" | "always")));
        if bad_autofix {
            let message = "The CI autofix default must be off, autopilot or always.";
            let field = FieldError {
                field: "ci_autofix".into(),
                code: "ci_autofix.invalid".into(),
                message: message.into(),
            };
            let shown = localised(lang, &field);
            return ApiError::invalid_fields(
                format!("{shown}: {text}"),
                vec![FieldError {
                    message: shown,
                    ..field
                }],
            );
        }
        let field = text.split('`').nth(1).unwrap_or_default().to_string();
        let field = FieldError {
            field,
            code: "settings.invalid".into(),
            message: lang
                .pick(
                    "Los ajustes no tienen el formato esperado.",
                    "The settings are not in the expected format.",
                )
                .into(),
        };
        ApiError::invalid_fields(format!("{}: {text}", field.message), vec![field])
    })?;
    settings.setup = settings
        .setup
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let mut errors = delilah_core::validate(&settings, project.kind);
    if project.kind == ProjectKind::Parent
        && !(settings.submodules.always.is_empty() && settings.submodules.never.is_empty())
    {
        let root = project.path.clone();
        let known: Vec<String> =
            tokio::task::spawn_blocking(move || delilah_git::list_submodules(&root))
                .await
                .map_err(|e| ApiError::internal(e.to_string()))?
                .map_err(|e| ApiError::unprocessable(e.to_string()))?
                .into_iter()
                .map(|s| s.path)
                .collect();
        for (list, key) in [
            (&settings.submodules.always, "always"),
            (&settings.submodules.never, "never"),
        ] {
            for (i, path) in list.iter().enumerate() {
                if !known.contains(path) {
                    errors.push(FieldError {
                        field: format!("submodules.{key}[{i}]"),
                        code: "submodules.unknown".into(),
                        message: format!("`{path}` is not a submodule of this project."),
                    });
                }
            }
        }
    }
    if !errors.is_empty() {
        for e in &mut errors {
            e.message = localised(lang, e);
        }
        let summary = lang
            .pick("Ajustes no válidos: ", "Invalid settings: ")
            .to_string()
            + &errors
                .iter()
                .map(|e| e.field.as_str())
                .collect::<Vec<_>>()
                .join(", ");
        return Err(ApiError::invalid_fields(summary, errors));
    }

    app.store.set_project_settings(&name, &settings).await?;
    project.settings = settings;
    app.emit(crate::events::Topic::Projects);
    Ok(Json(project))
}

/// The message of a field error in the app's language, by its stable code. Messages
/// that carry a name keep the English core text when Spanish has no template for them.
fn localised(lang: crate::lang::Lang, e: &FieldError) -> String {
    let (es, en) = match e.code.as_str() {
        "branch.empty" => (
            "La plantilla de rama está vacía.",
            "The branch template is empty.",
        ),
        "branch.missing_ticket" => (
            "La plantilla de rama debe contener `{ticket}`.",
            "The branch template must contain `{ticket}`.",
        ),
        "branch.unknown_placeholder" => (
            "La plantilla de rama tiene un marcador desconocido; usa `{ticket}` o `{slug}`.",
            "The branch template has an unknown placeholder; use `{ticket}` or `{slug}`.",
        ),
        "shared.path_empty" => ("La ruta está vacía.", "The path is empty."),
        "shared.path_absolute" => (
            "La ruta debe ser relativa al proyecto.",
            "The path must be relative to the project.",
        ),
        "shared.path_parent" => (
            "La ruta no debe contener `..`.",
            "The path must not contain `..`.",
        ),
        "shared.path_duplicate" => (
            "La ruta ya está en la lista.",
            "The path is already listed.",
        ),
        "submodules.not_parent" => (
            "Las reglas de submódulos solo valen para proyectos parent.",
            "Submodule rules only apply to parent projects.",
        ),
        "submodules.conflict" => (
            "El submódulo está en las listas always y never a la vez.",
            "The submodule is in both the always and never lists.",
        ),
        "ci_autofix.invalid" => (
            "El valor por defecto del autofix de CI debe ser off, autopilot o always.",
            "The CI autofix default must be off, autopilot or always.",
        ),
        "submodules.unknown" => (
            "El proyecto no tiene ese submódulo.",
            "This project has no such submodule.",
        ),
        "workflow.blank" => ("El comando está vacío.", "The command is empty."),
        "workflow.unknown_placeholder" => (
            "El comando tiene un marcador desconocido; usa `{ticket}`, `{title}` o `{task}`.",
            "The command has an unknown placeholder; use `{ticket}`, `{title}` or `{task}`.",
        ),
        "workflow.placeholder_not_allowed" => (
            "`{spec_dir}` solo puede usarse en el comando de implementar.",
            "`{spec_dir}` can only be used in the implement command.",
        ),
        "workflow.unbalanced_brace" => (
            "Llave sin pareja; escribe `{{` o `}}` para una llave literal.",
            "Unmatched brace; write `{{` or `}}` for a literal brace.",
        ),
        _ => return e.message.clone(),
    };
    lang.pick(es, en).to_string()
}

/// `DELETE /api/v1/projects/{name}`: refused while a task of it has a workspace, so no
/// work is lost; its own sessions stop and go, its finished tasks stay.
pub async fn delete_project(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
) -> Result<StatusCode, ApiError> {
    app.store.project(&name).await?;
    if let Some(task) = app.store.project_in_use(&name).await? {
        return Err(ApiError::conflict(format!(
            "{task} still has a workspace: mark it done and archive it first"
        )));
    }
    let owner = crate::store_sessions::project_owner(&name);
    for live in app.sessions.of_task(&owner) {
        let _ = live.runtime.kill();
    }
    app.store.delete_project(&name).await?;
    for topic in [
        crate::events::Topic::Projects,
        crate::events::Topic::Tasks,
        crate::events::Topic::Sessions,
    ] {
        app.emit(topic);
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Leaves out the entries whose path is in the project's `never` rule.
fn without_never<T>(items: Vec<T>, never: &[String], path: impl Fn(&T) -> &String) -> Vec<T> {
    items
        .into_iter()
        .filter(|i| !never.contains(path(i)))
        .collect()
}

#[derive(Debug, Default, Deserialize)]
pub struct SubmodulesQuery {
    /// Every submodule, `never` ones included (for the settings screen, which edits the rules).
    #[serde(default)]
    pub all: bool,
}

/// The submodules a `parent` project offers, for the "new task" form: without the `never`
/// ones unless `?all=true`.
pub async fn submodules(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
    axum::extract::Query(q): axum::extract::Query<SubmodulesQuery>,
) -> Result<Json<Vec<delilah_git::Submodule>>, ApiError> {
    let project = app.store.project(&name).await?;
    if project.kind != ProjectKind::Parent {
        return Ok(Json(Vec::new()));
    }
    let never = project.settings.submodules.never.clone();
    let subs = tokio::task::spawn_blocking(move || delilah_git::list_submodules(&project.path))
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .map_err(|e| ApiError::unprocessable(e.to_string()))?;
    if q.all {
        return Ok(Json(subs));
    }
    Ok(Json(without_never(subs, &never, |s| &s.path)))
}

/// `GET /api/v1/projects/{name}/skills`: the skills and commands Claude Code can run
/// for the project. Unreadable files are skipped, so this never fails because of one.
pub async fn skills(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
) -> Result<Json<Vec<crate::skills::Skill>>, ApiError> {
    let project = app.store.project(&name).await?;
    // The user's Claude Code config lives under their own home, not Delilah's.
    // Without a HOME only the project's own are listed (an empty path would resolve
    // `.claude` against the daemon's working folder).
    let home = std::env::var_os("HOME")
        .filter(|h| !h.is_empty())
        .map(PathBuf::from);
    let list =
        tokio::task::spawn_blocking(move || crate::skills::list(home.as_deref(), &project.path))
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?;
    Ok(Json(list))
}

/// The most branches `GET /projects/{name}/branches` lists.
const MAX_BRANCHES: usize = 200;

#[derive(Debug, serde::Serialize, PartialEq, Eq)]
pub struct BranchList {
    pub default: String,
    pub branches: Vec<String>,
}

/// The branches a task can start from: local ones and `origin`'s, without the remote
/// prefix, the default first, then alphabetical, at most [`MAX_BRANCHES`].
pub(crate) fn list_branches(dir: &std::path::Path) -> Result<BranchList, String> {
    let git = |args: &[&str]| -> Result<String, String> {
        let out = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .output()
            .map_err(|e| e.to_string())?;
        match out.status.success() {
            true => Ok(String::from_utf8_lossy(&out.stdout).trim().to_string()),
            false => Err(String::from_utf8_lossy(&out.stderr).trim().to_string()),
        }
    };
    let refs = git(&[
        "for-each-ref",
        "--format=%(refname)",
        "refs/heads",
        "refs/remotes/origin",
    ])?;
    let mut names: Vec<String> = refs
        .lines()
        .filter_map(|r| {
            r.strip_prefix("refs/heads/")
                .or_else(|| r.strip_prefix("refs/remotes/origin/"))
        })
        .filter(|n| *n != "HEAD")
        .map(String::from)
        .collect();
    names.sort();
    names.dedup();
    let default = git(&["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
        .ok()
        .and_then(|r| r.strip_prefix("origin/").map(String::from))
        .filter(|d| names.contains(d))
        .or_else(|| {
            git(&["branch", "--show-current"])
                .ok()
                .filter(|b| !b.is_empty())
        })
        .or_else(|| names.first().cloned())
        .unwrap_or_default();
    names.retain(|n| *n != default);
    names.insert(0, default.clone());
    names.truncate(MAX_BRANCHES);
    Ok(BranchList {
        default,
        branches: names,
    })
}

/// `GET /api/v1/projects/{name}/branches`: where a new task can branch from.
pub async fn branches(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
) -> Result<Json<BranchList>, ApiError> {
    let project = app.store.project(&name).await?;
    let list = tokio::task::spawn_blocking(move || list_branches(&project.path))
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .map_err(ApiError::unprocessable)?;
    Ok(Json(list))
}

#[derive(Debug, Deserialize)]
pub struct SuggestRequest {
    pub key: String,
    pub title: String,
    #[serde(default)]
    pub components: Vec<String>,
    /// Defaults to the Jira ticket's description, when Jira has it.
    pub description: Option<String>,
}

#[derive(Debug, serde::Serialize)]
pub struct SuggestResponse {
    pub submodules: Vec<suggest::Suggestion>,
    pub model: &'static str,
}

/// Asks Claude, read-only and on a small model, which submodules a ticket touches.
pub async fn suggest_submodules(
    State(app): State<AppState>,
    axum::extract::Path(name): axum::extract::Path<String>,
    Json(req): Json<SuggestRequest>,
) -> Result<Json<SuggestResponse>, ApiError> {
    let project = app.store.project(&name).await?;
    if project.kind != ProjectKind::Parent {
        return Err(ApiError::bad_request(format!(
            "{name} is a repo project: it has no submodules"
        )));
    }
    let root = project.path.clone();
    let never = project.settings.submodules.never.clone();
    let known: Vec<String> =
        tokio::task::spawn_blocking(move || delilah_git::list_submodules(&root))
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?
            .map_err(|e| ApiError::unprocessable(e.to_string()))?
            .into_iter()
            .map(|s| s.path)
            .filter(|p| !never.contains(p))
            .collect();
    let description = match req.description {
        Some(d) => d,
        None => crate::jira::fetch_issue(&app, &req.key)
            .await
            .map(|i| i.description)
            .unwrap_or_default(),
    };
    let prompt = suggest::prompt(
        &suggest::Ticket {
            key: &req.key,
            title: &req.title,
            components: &req.components,
            description: &description,
        },
        &known,
        app.lang().name(),
    );

    let mut cmd = tokio::process::Command::new(&app.config.claude_bin);
    cmd.env_clear()
        .envs(oneshot::env())
        .args(suggest::args(&prompt))
        .current_dir(&project.path)
        .stdin(std::process::Stdio::null())
        .kill_on_drop(true);
    let output = tokio::time::timeout(SUGGEST_TIMEOUT, cmd.output())
        .await
        .map_err(|_| {
            ApiError::unprocessable("Claude took more than 2 minutes; pick the submodules by hand")
        })?
        .map_err(|e| ApiError::internal(format!("cannot run claude: {e}")))?;
    let submodules = suggest::parse(&String::from_utf8_lossy(&output.stdout), &known)
        .map_err(ApiError::unprocessable)?;
    let submodules = without_never(
        submodules,
        &project.settings.submodules.never,
        |s: &suggest::Suggestion| &s.path,
    );
    tracing::info!(task = %req.key, suggested = submodules.len(), "suggested submodules");
    Ok(Json(SuggestResponse {
        submodules,
        model: suggest::MODEL,
    }))
}

const SUGGEST_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(120);

#[derive(Debug, Deserialize)]
pub struct InspectRequest {
    pub path: PathBuf,
}

/// What a folder would be as a project, to prefill the "add project" form.
#[derive(Debug, serde::Serialize)]
pub struct Inspection {
    /// Root of the repo containing the folder.
    pub path: PathBuf,
    pub name: String,
    pub kind: ProjectKind,
    pub submodules: usize,
}

pub async fn inspect(Json(req): Json<InspectRequest>) -> Result<Json<Inspection>, ApiError> {
    let path = req.path.clone();
    let inspection = tokio::task::spawn_blocking(move || -> Result<Inspection, String> {
        let root = delilah_git::repo_root(&path)
            .map_err(|_| format!("{} is not a git repo", path.display()))?;
        let submodules = delilah_git::list_submodules(&root)
            .map_err(|e| e.to_string())?
            .len();
        let name = root
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        Ok(Inspection {
            kind: if submodules > 0 {
                ProjectKind::Parent
            } else {
                ProjectKind::Repo
            },
            path: root,
            name,
            submodules,
        })
    })
    .await
    .map_err(|e| ApiError::internal(e.to_string()))?
    .map_err(ApiError::unprocessable)?;
    Ok(Json(inspection))
}

/// The root of the repo at `path`; a `parent` one must actually have submodules.
async fn checked_root(path: PathBuf, kind: ProjectKind) -> Result<PathBuf, ApiError> {
    tokio::task::spawn_blocking(move || -> Result<PathBuf, String> {
        let root = delilah_git::repo_root(&path)
            .map_err(|_| format!("{} is not a git repo", path.display()))?;
        if kind == ProjectKind::Parent
            && delilah_git::list_submodules(&root)
                .map_err(|e| e.to_string())?
                .is_empty()
        {
            return Err(format!(
                "{} has no submodules; add it with --kind repo",
                root.display()
            ));
        }
        Ok(root)
    })
    .await
    .map_err(|e| ApiError::internal(e.to_string()))?
    .map_err(ApiError::unprocessable)
}

#[cfg(test)]
mod tests {
    use std::process::Command;

    use axum::body::Body;
    use axum::http::Request;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::{suggest, without_never};
    use crate::config::Config;
    use crate::state::AppState;
    use crate::store::Store;

    async fn inspect(path: &std::path::Path) -> (axum::http::StatusCode, Value) {
        let config = Config {
            home: std::env::temp_dir(),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let app = crate::api::router(AppState::new(Store::in_memory().await.unwrap(), config));
        let req = Request::post("/api/v1/projects/inspect")
            .header("content-type", "application/json")
            .body(Body::from(json!({ "path": path }).to_string()))
            .unwrap();
        let res = app.oneshot(req).await.unwrap();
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

    #[tokio::test]
    async fn proposes_kind_and_name_from_the_folder() {
        let dir = std::env::temp_dir().join(format!("delilah-inspect-{}", uuid::Uuid::new_v4()));
        let fixture = Command::new("bash")
            .arg(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/../../scripts/make-fixture-parent.sh"
            ))
            .arg(dir.join("env"))
            .output()
            .unwrap();
        assert!(fixture.status.success());

        // A subfolder of the parent: the project is its root, with submodules.
        let (_, parent) = inspect(&dir.join("env/parent/svc-payments/..")).await;
        assert_eq!(parent["kind"], "parent");
        assert_eq!(parent["name"], "parent");
        assert_eq!(parent["submodules"], 4);

        let (_, repo) = inspect(&dir.join("env/parent/svc-orders/src")).await;
        assert_eq!(repo["kind"], "repo");
        assert_eq!(repo["name"], "svc-orders");

        let (status, body) = inspect(&dir).await;
        assert_eq!(status, axum::http::StatusCode::UNPROCESSABLE_ENTITY);
        assert!(body["error"].as_str().unwrap().contains("not a git repo"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    use axum::http::StatusCode;

    struct Env {
        app: axum::Router,
        dir: std::path::PathBuf,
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

    fn json_req(method: &str, uri: &str, body: String) -> Request<Body> {
        Request::builder()
            .method(method)
            .uri(uri)
            .header("content-type", "application/json")
            .body(Body::from(body))
            .unwrap()
    }

    /// An app with the fixture parent (`parent`) and its repo `svc-orders` registered.
    async fn env() -> Env {
        let dir = std::env::temp_dir().join(format!("delilah-settings-{}", uuid::Uuid::new_v4()));
        let fixture = Command::new("bash")
            .arg(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/../../scripts/make-fixture-parent.sh"
            ))
            .arg(dir.join("env"))
            .output()
            .unwrap();
        assert!(fixture.status.success());
        let config = Config {
            home: dir.join("home"),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            agent_program: None,
            claude_bin: "claude".into(),
            ..crate::config::Config::test_defaults()
        };
        let app = crate::api::router(AppState::new(Store::in_memory().await.unwrap(), config));
        for (path, kind) in [("parent", "parent"), ("parent/svc-orders", "repo")] {
            let (status, _) = call(
                &app,
                json_req(
                    "POST",
                    "/api/v1/projects",
                    json!({ "path": dir.join("env").join(path), "kind": kind }).to_string(),
                ),
            )
            .await;
            assert_eq!(status, StatusCode::CREATED);
        }
        Env { app, dir }
    }

    async fn put(env: &Env, name: &str, body: Value) -> (StatusCode, Value) {
        call(
            &env.app,
            json_req(
                "PUT",
                &format!("/api/v1/projects/{name}/settings"),
                body.to_string(),
            ),
        )
        .await
    }

    async fn project(env: &Env, name: &str) -> Value {
        let (_, all) = call(
            &env.app,
            Request::get("/api/v1/projects")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        all.as_array()
            .unwrap()
            .iter()
            .find(|p| p["name"] == name)
            .unwrap()
            .clone()
    }

    #[tokio::test]
    async fn templates_are_saved_and_validated() {
        let env = env().await;
        let mut settings = project(&env, "svc-orders").await["settings"].clone();
        settings["templates"] = json!([{"name": "Bug", "text": "Fix it"}]);
        let (status, body) = put(&env, "svc-orders", settings.clone()).await;
        assert_eq!(status, StatusCode::OK, "{body}");
        assert_eq!(
            project(&env, "svc-orders").await["settings"]["templates"][0]["name"],
            "Bug"
        );
        settings["templates"] = json!([{"name": "", "text": "x"}]);
        let (status, body) = put(&env, "svc-orders", settings).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(body["fields"][0]["field"], "templates[0].name");
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn branches_lists_the_default_first() {
        let env = env().await;
        let uri = "/api/v1/projects/svc-orders/branches";
        let (status, body) = call(&env.app, Request::get(uri).body(Body::empty()).unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        let list = body["branches"].as_array().unwrap();
        assert!(!list.is_empty() && list.len() <= 200);
        assert_eq!(list[0], body["default"]);
        assert!(!body["default"].as_str().unwrap().is_empty());
        let (status, _) = call(
            &env.app,
            Request::get("/api/v1/projects/nope/branches")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[test]
    fn list_branches_puts_the_default_first_and_hides_the_remote_prefix() {
        let dir = std::env::temp_dir().join(format!("delilah-br-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let g = |args: &[&str]| {
            let o = Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(args)
                .output()
                .unwrap();
            assert!(o.status.success(), "{args:?}");
        };
        g(&["init", "-q", "-b", "trunk"]);
        g(&[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "x",
        ]);
        g(&["branch", "alpha"]);
        g(&["update-ref", "refs/remotes/origin/zeta", "HEAD"]);
        let list = crate::projects::list_branches(&dir).unwrap();
        assert_eq!(list.default, "trunk");
        assert_eq!(list.branches, ["trunk", "alpha", "zeta"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn list_reports_default_settings() {
        let env = env().await;
        let p = project(&env, "parent").await;
        assert_eq!(p["settings"]["branch"], Value::Null);
        assert_eq!(p["settings"]["workspace"], Value::Null);
        assert!(p["settings"]["shared"].as_array().unwrap().is_empty());
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_saves_and_returns_the_project() {
        let env = env().await;
        let (status, body) = put(
            &env,
            "parent",
            json!({
                "branch": "fix/{ticket}-{slug}",
                "setup": "  make deps  ",
                "shared": [{ "path": ".env" }],
                "submodules": { "always": ["svc-orders"], "never": ["common-lib"] },
            }),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{body}");
        assert_eq!(body["name"], "parent");
        assert_eq!(body["settings"]["setup"], "make deps");
        let saved = project(&env, "parent").await;
        assert_eq!(saved["settings"]["branch"], "fix/{ticket}-{slug}");
        assert_eq!(saved["settings"]["submodules"]["always"][0], "svc-orders");
        // Missing fields are defaults: a PUT replaces.
        let (_, body) = put(&env, "parent", json!({ "setup": "   " })).await;
        assert_eq!(body["settings"]["branch"], Value::Null);
        assert!(body["settings"]["setup"].is_null());
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_rejects_invalid_input_and_saves_nothing() {
        let env = env().await;
        let (status, body) = put(
            &env,
            "parent",
            json!({ "branch": "feature/x", "shared": [{ "path": "/etc" }] }),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        let fields = body["fields"].as_array().unwrap();
        let codes: Vec<_> = fields
            .iter()
            .map(|f| (f["field"].as_str().unwrap(), f["code"].as_str().unwrap()))
            .collect();
        assert!(codes.contains(&("branch", "branch.missing_ticket")));
        assert!(codes.contains(&("shared[0].path", "shared.path_absolute")));
        assert!(
            fields
                .iter()
                .all(|f| !f["message"].as_str().unwrap().is_empty())
        );
        assert!(body["error"].as_str().unwrap().contains("branch"));
        let saved = project(&env, "parent").await;
        assert_eq!(saved["settings"]["branch"], Value::Null);
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn ci_autofix_default_is_saved_and_unknown_values_are_a_field_error() {
        let env = env().await;
        let p = project(&env, "parent").await;
        assert_eq!(p["settings"]["ci_autofix"], "autopilot");
        let (status, body) = put(&env, "parent", json!({ "ci_autofix": "always" })).await;
        assert_eq!(status, StatusCode::OK, "{body}");
        assert_eq!(body["settings"]["ci_autofix"], "always");
        let (status, body) = put(&env, "parent", json!({ "ci_autofix": "sometimes" })).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        let f = &body["fields"][0];
        assert_eq!(f["field"], "ci_autofix");
        assert_eq!(f["code"], "ci_autofix.invalid");
        assert!(!f["message"].as_str().unwrap().is_empty());
        let (status, body) = put(&env, "parent", json!({ "ci_autofix": 1 })).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["fields"][0]["field"], "ci_autofix");
        assert_eq!(body["fields"][0]["code"], "ci_autofix.invalid");
        let saved = project(&env, "parent").await;
        assert_eq!(saved["settings"]["ci_autofix"], "always");
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn submodules_omit_the_never_ones() {
        let env = env().await;
        let (status, _) = put(
            &env,
            "parent",
            json!({ "submodules": { "never": ["common-lib"] } }),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, body) = call(
            &env.app,
            Request::builder()
                .uri("/api/v1/projects/parent/submodules")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let paths: Vec<&str> = body
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["path"].as_str().unwrap())
            .collect();
        assert!(paths.contains(&"svc-orders"), "{paths:?}");
        assert!(!paths.contains(&"common-lib"), "{paths:?}");
        let (status, body) = call(
            &env.app,
            Request::builder()
                .uri("/api/v1/projects/parent/submodules?all=true")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let paths: Vec<&str> = body
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["path"].as_str().unwrap())
            .collect();
        assert!(paths.contains(&"svc-orders"), "{paths:?}");
        assert!(paths.contains(&"common-lib"), "{paths:?}");
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[test]
    fn suggestions_drop_the_never_ones() {
        let s = |p: &str| suggest::Suggestion {
            path: p.into(),
            reason: String::new(),
        };
        let kept = without_never(
            vec![s("a"), s("b")],
            &["b".to_string()],
            |s: &suggest::Suggestion| &s.path,
        );
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].path, "a");
    }

    #[tokio::test]
    async fn put_rejects_a_submodule_the_parent_lacks() {
        let env = env().await;
        let (status, body) = put(
            &env,
            "parent",
            json!({ "submodules": { "always": ["svc-orders", "nope"] } }),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["fields"][0]["field"], "submodules.always[1]");
        assert_eq!(body["fields"][0]["code"], "submodules.unknown");
        assert_eq!(body["fields"].as_array().unwrap().len(), 1);
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_rejects_bad_workflow_templates_with_localised_fields() {
        let env = env().await;
        let (status, body) = put(
            &env,
            "parent",
            json!({ "workflow": { "kind": "single", "start": { "type": "message", "template": "/fix {foo}" } } }),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        let f = &body["fields"][0];
        assert_eq!(f["field"], "workflow.start.template");
        assert_eq!(f["code"], "workflow.unknown_placeholder");
        assert!(f["message"].as_str().unwrap().contains("placeholder"));
        let (status, body) = put(
            &env,
            "parent",
            json!({ "workflow": { "kind": "single", "start": { "type": "message", "template": "  " } } }),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["fields"][0]["code"], "workflow.blank");
        assert_eq!(body["fields"][0]["message"], "The command is empty.");
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_rejects_a_phased_workflow_missing_its_review() {
        let env = env().await;
        let (status, body) = put(
            &env,
            "parent",
            json!({ "workflow": { "kind": "phased", "plan": "/feature {task}", "implement": "/orchestrate {spec_dir}", "review": " " } }),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(body["fields"][0]["field"], "workflow.review");
        assert_eq!(body["fields"][0]["code"], "workflow.blank");
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn skills_endpoint_is_200_for_a_project_and_404_for_unknown() {
        let env = env().await;
        let proj = env.dir.join("env/parent/.claude/commands");
        std::fs::create_dir_all(&proj).unwrap();
        std::fs::write(proj.join("zz-test-skill.md"), "Does a thing\n").unwrap();
        let (status, body) = call(
            &env.app,
            Request::get("/api/v1/projects/parent/skills")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(
            body.as_array()
                .unwrap()
                .iter()
                .any(|s| s["name"] == "zz-test-skill"
                    && s["source"] == "project"
                    && s["description"] == "Does a thing")
        );
        let (status, _) = call(
            &env.app,
            Request::get("/api/v1/projects/ghost/skills")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_unknown_project_is_404() {
        let env = env().await;
        let (status, _) = put(&env, "ghost", json!({})).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn put_unknown_key_or_wrong_type_is_422_with_fields() {
        let env = env().await;
        let (status, body) = put(&env, "parent", json!({ "bogus": 1 })).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["fields"][0]["field"], "bogus");
        let (status, body) = put(&env, "parent", json!({ "shared": "x" })).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert!(body["fields"].is_array());
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn changing_parent_to_repo_clears_submodule_rules() {
        let env = env().await;
        let (status, _) = put(
            &env,
            "parent",
            json!({ "submodules": { "always": ["svc-orders"] } }),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, body) = call(
            &env.app,
            json_req(
                "PATCH",
                "/api/v1/projects/parent",
                json!({ "kind": "repo" }).to_string(),
            ),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{body}");
        let p = project(&env, "parent").await;
        assert!(
            p["settings"]["submodules"]["always"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        std::fs::remove_dir_all(&env.dir).unwrap();
    }

    #[tokio::test]
    async fn patch_sets_keeps_and_clears_the_preview_command() {
        let store = Store::in_memory().await.unwrap();
        store
            .create_project(&delilah_core::Project {
                name: "web".into(),
                path: "/w/web".into(),
                kind: delilah_core::ProjectKind::Repo,
                workflow: "project".into(),
                settings: Default::default(),
                preview_command: None,
            })
            .await
            .unwrap();
        let config = Config {
            home: std::env::temp_dir(),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            agent_program: None,
            claude_projects: crate::config::Config::scratch_projects(),
            claude_bin: "claude".into(),
            ..crate::config::Config::test_defaults()
        };
        let app = crate::api::router(AppState::new(store, config));
        let send = |method: &'static str, uri: &'static str, body: Option<Value>| {
            let app = app.clone();
            async move {
                let req = Request::builder()
                    .method(method)
                    .uri(uri)
                    .header("content-type", "application/json")
                    .body(Body::from(body.map(|b| b.to_string()).unwrap_or_default()))
                    .unwrap();
                let res = app.oneshot(req).await.unwrap();
                let bytes = http_body_util::BodyExt::collect(res.into_body())
                    .await
                    .unwrap()
                    .to_bytes();
                serde_json::from_slice::<Value>(&bytes).unwrap_or(Value::Null)
            }
        };
        let patch = |body: Value| send("PATCH", "/api/v1/projects/web", Some(body));

        let set = patch(json!({ "preview_command": "npm run dev" })).await;
        assert_eq!(set["preview_command"], "npm run dev");
        let listed = send("GET", "/api/v1/projects", None).await;
        assert_eq!(listed[0]["preview_command"], "npm run dev");

        // Absent keeps it.
        let kept = patch(json!({ "workflow": "prompt" })).await;
        assert_eq!(kept["preview_command"], "npm run dev");
        let listed = send("GET", "/api/v1/projects", None).await;
        assert_eq!(listed[0]["preview_command"], "npm run dev");

        let cleared = patch(json!({ "preview_command": "" })).await;
        assert_eq!(cleared["preview_command"], Value::Null);
        patch(json!({ "preview_command": "x" })).await;
        let cleared = patch(json!({ "preview_command": null })).await;
        assert_eq!(cleared["preview_command"], Value::Null);
        let listed = send("GET", "/api/v1/projects", None).await;
        assert_eq!(listed[0]["preview_command"], Value::Null);
    }
}
