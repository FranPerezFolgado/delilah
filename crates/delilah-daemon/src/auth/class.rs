//! Permission class of every route, in one place (spec 018, FR-064). Local callers are not
//! affected; a device may use `read`, `answer` and `launch` routes, never
//! `destructive-config`, and a route missing from the table is refused to it (fail closed).
//!
//! One row per method: a path with a read `GET` and a destructive `DELETE` has two rows.
//! The paths are the patterns `api::router` registers, which is what axum's `MatchedPath`
//! reports. A test walks the router's source and fails if a route has no row, or a row no route.

use axum::extract::{MatchedPath, Request};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::api::ApiError;
use crate::auth::caller::{Caller, is_device};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Class {
    /// Looks, changes nothing.
    Read,
    /// Answers something an agent waits on, or moves a task along.
    Answer,
    /// Starts new work (a task, a run, a session).
    Launch,
    /// Deletes, configures, or runs things on the Mac: desktop only.
    DestructiveConfig,
    /// Carries no data and needs no token (the pairing redeem, the static mobile app).
    Exempt,
}

impl Class {
    /// Whether a device may call a route of this class.
    pub fn device_allowed(self) -> bool {
        !matches!(self, Class::DestructiveConfig)
    }
}

use Class::{Answer, DestructiveConfig as Dest, Launch, Read};

/// `(method, route pattern, class)`.
pub const CLASSES: &[(&str, &str, Class)] = &[
    ("GET", "/api/v1/health", Read),
    ("GET", "/api/v1/tasks", Read),
    ("POST", "/api/v1/tasks", Launch),
    ("GET", "/api/v1/tasks/{key}", Read),
    ("PATCH", "/api/v1/tasks/{key}", Dest),
    ("DELETE", "/api/v1/tasks/{key}", Dest),
    ("GET", "/api/v1/tasks/{key}/events", Read),
    ("POST", "/api/v1/tasks/{key}/events", Dest),
    ("GET", "/api/v1/tasks/{key}/history", Read),
    ("GET", "/api/v1/tasks/{key}/terminal", Read),
    ("POST", "/api/v1/tasks/{key}/runtime", Dest),
    ("GET", "/api/v1/tasks/{key}/sessions", Read),
    ("POST", "/api/v1/tasks/{key}/sessions", Launch),
    ("GET", "/api/v1/tasks/{key}/preview", Read),
    ("POST", "/api/v1/tasks/{key}/preview", Dest),
    ("DELETE", "/api/v1/tasks/{key}/preview", Dest),
    ("GET", "/api/v1/prs", Read),
    ("GET", "/api/v1/tasks/{key}/prs", Read),
    ("POST", "/api/v1/tasks/{key}/prs", Dest),
    ("GET", "/api/v1/tasks/{key}/prs/proposal", Read),
    ("POST", "/api/v1/tasks/{key}/prs/refresh", Answer),
    ("POST", "/api/v1/tasks/{key}/prs/link", Dest),
    ("DELETE", "/api/v1/tasks/{key}/prs/{id}", Dest),
    ("POST", "/api/v1/pr-notices/{id}/forward", Answer),
    ("POST", "/api/v1/pr-notices/{id}/dismiss", Answer),
    ("GET", "/api/v1/sessions", Read),
    ("GET", "/api/v1/activity", Read),
    ("GET", "/api/v1/activity/history", Read),
    ("GET", "/api/v1/preferences/{key}", Read),
    ("PUT", "/api/v1/preferences/{key}", Dest),
    ("GET", "/api/v1/sessions/{id}/terminal", Read),
    ("GET", "/api/v1/sessions/{id}/live", Read),
    ("POST", "/api/v1/sessions/{id}/close", Answer),
    ("POST", "/api/v1/sessions/{id}/reopen", Answer),
    ("POST", "/api/v1/sessions/{id}/allow-edits", Dest),
    ("POST", "/api/v1/projects/{name}/sessions", Launch),
    ("POST", "/api/v1/tasks/{key}/reopen", Answer),
    ("POST", "/api/v1/tasks/{key}/prs/{id}/merge", Dest),
    ("POST", "/api/v1/tasks/{key}/prs/{id}/ready", Dest),
    ("GET", "/api/v1/tasks/{key}/setup", Read),
    ("GET", "/api/v1/tasks/{key}/setup/log", Read),
    ("GET", "/api/v1/tasks/{key}/subtasks", Read),
    ("POST", "/api/v1/tasks/{key}/make-parent-task", Dest),
    ("POST", "/api/v1/tasks/{key}/attach", Dest),
    ("POST", "/api/v1/tasks/{key}/detach", Dest),
    ("POST", "/api/v1/tasks/{key}/review-comments", Dest),
    ("POST", "/api/v1/tasks/{key}/prs/{id}/checks/rerun", Dest),
    ("PUT", "/api/v1/tasks/{key}/prs/{id}/merge-when-green", Dest),
    (
        "DELETE",
        "/api/v1/tasks/{key}/prs/{id}/merge-when-green",
        Dest,
    ),
    ("POST", "/api/v1/tasks/{key}/push-branch", Dest),
    ("GET", "/api/v1/tasks/{key}/base-status", Read),
    ("POST", "/api/v1/tasks/{key}/update-branch", Dest),
    ("POST", "/api/v1/inbox/{id}/dismiss", Answer),
    ("POST", "/api/v1/inbox/clear", Answer),
    ("POST", "/api/v1/inbox/restore", Answer),
    ("GET", "/api/v1/inbox/digest", Read),
    ("POST", "/api/v1/inbox/digest/seen", Answer),
    ("PUT", "/api/v1/push/subscription", Answer),
    ("DELETE", "/api/v1/push/subscription", Answer),
    ("GET", "/api/v1/push/vapid", Read),
    ("POST", "/api/v1/push/test", Answer),
    ("POST", "/api/v1/passkey/register/start", Answer),
    ("POST", "/api/v1/passkey/register/finish", Answer),
    ("POST", "/api/v1/passkey/verify/start", Answer),
    ("POST", "/api/v1/passkey/verify/finish", Answer),
    ("GET", "/api/v1/jira/issues/{key}/subtasks", Read),
    ("GET", "/api/v1/jira/issues/{key}/import", Read),
    ("POST", "/api/v1/jira/issues/{key}/import", Launch),
    ("POST", "/api/v1/sessions/{id}/runtime", Dest),
    ("POST", "/api/v1/tasks/{key}/resume", Launch),
    ("POST", "/api/v1/tasks/{key}/done", Answer),
    ("POST", "/api/v1/tasks/{key}/archive", Dest),
    ("POST", "/api/v1/tasks/{key}/setup/retry", Dest),
    ("POST", "/api/v1/tasks/{key}/setup/skip", Dest),
    ("POST", "/api/v1/tasks/{key}/setup/cancel", Dest),
    ("GET", "/api/v1/usage", Read),
    ("GET", "/api/v1/mac", Read),
    ("POST", "/api/v1/mac/keep-awake", Answer),
    ("GET", "/api/v1/events", Read),
    ("GET", "/api/v1/logs", Dest),
    ("GET", "/api/v1/specs", Read),
    ("GET", "/api/v1/inbox", Read),
    ("POST", "/api/v1/tasks/{key}/phase", Launch),
    ("POST", "/api/v1/tasks/{key}/saving-mode", Answer),
    ("POST", "/api/v1/tasks/{key}/handoff", Answer),
    ("POST", "/api/v1/tasks/{key}/autopilot", Answer),
    ("POST", "/api/v1/tasks/{key}/autofix", Answer),
    ("POST", "/api/v1/tasks/{key}/review-hint/dismiss", Answer),
    ("POST", "/api/v1/sessions/{id}/reply", Answer),
    ("GET", "/api/v1/sessions/{id}/conversation", Read),
    (
        "GET",
        "/api/v1/sessions/{id}/conversation/tools/{tool_use_id}",
        Read,
    ),
    ("POST", "/api/v1/sessions/{id}/messages", Answer),
    ("DELETE", "/api/v1/sessions/{id}/messages/{entry}", Answer),
    ("POST", "/api/v1/sessions/{id}/stop", Answer),
    ("POST", "/api/v1/sessions/stop-all", Answer),
    ("GET", "/api/v1/tasks/{key}/changes", Read),
    ("GET", "/api/v1/tasks/{key}/changes/diff", Read),
    ("GET", "/api/v1/tasks/{key}/tree", Read),
    ("GET", "/api/v1/tasks/{key}/files", Read),
    ("GET", "/api/v1/tasks/{key}/file", Read),
    ("PUT", "/api/v1/tasks/{key}/file", Dest),
    ("GET", "/api/v1/tasks/{key}/image", Read),
    ("GET", "/api/v1/tasks/{key}/spec", Read),
    ("GET", "/api/v1/tasks/{key}/spec/files/{name}", Read),
    ("GET", "/api/v1/jira", Read),
    ("PUT", "/api/v1/jira", Dest),
    ("GET", "/api/v1/jira/issues", Read),
    ("GET", "/api/v1/jira/issues/{key}", Read),
    ("GET", "/api/v1/projects", Read),
    ("POST", "/api/v1/projects", Dest),
    ("POST", "/api/v1/projects/inspect", Dest),
    ("PATCH", "/api/v1/projects/{name}", Dest),
    ("DELETE", "/api/v1/projects/{name}", Dest),
    ("PUT", "/api/v1/projects/{name}/settings", Dest),
    ("GET", "/api/v1/projects/{name}/skills", Read),
    ("GET", "/api/v1/projects/{name}/branches", Read),
    ("POST", "/api/v1/tasks/{key}/attachments", Launch),
    ("GET", "/api/v1/projects/{name}/submodules", Read),
    ("POST", "/api/v1/projects/{name}/branch-name", Launch),
    ("POST", "/api/v1/projects/{name}/suggest-submodules", Launch),
    ("POST", "/api/v1/model-suggestion", Launch),
    ("POST", "/api/v1/runs", Launch),
    ("GET", "/api/v1/mobile", Dest),
    ("PUT", "/api/v1/mobile", Dest),
    ("GET", "/m", Class::Exempt),
    ("GET", "/m/", Class::Exempt),
    ("GET", "/m/{*path}", Class::Exempt),
    ("POST", "/api/v1/devices/pairing", Dest),
    ("POST", "/api/v1/devices/pair", Class::Exempt),
    ("GET", "/api/v1/devices", Dest),
    ("DELETE", "/api/v1/devices/{id}", Dest),
    ("POST", "/hooks/claude", Dest),
    ("POST", "/hooks/claude/statusline", Dest),
    ("POST", "/hooks/claude/ask", Dest),
    ("POST", "/hooks/claude/guard", Dest),
    ("POST", "/api/v1/tasks/{key}/branch", Dest),
    ("POST", "/api/v1/asks/{id}/answer", Answer),
    ("POST", "/api/v1/asks/{id}/release", Answer),
    ("POST", "/api/v1/sessions/{id}/permissions/{ask}", Answer),
];

/// The class of a route, by the method and the pattern axum matched.
pub fn class_of(method: &str, pattern: &str) -> Option<Class> {
    CLASSES
        .iter()
        .find(|(m, p, _)| *m == method && *p == pattern)
        .map(|(_, _, c)| *c)
}

/// Route layer: refuses a device a route that is destructive-config or not in the table.
/// A request with no caller (an exempt, token-less one) gets through only on an exempt row.
pub async fn enforce(req: Request, next: Next) -> Response {
    match req.extensions().get::<Caller>() {
        Some(Caller::Local) => return next.run(req).await,
        Some(Caller::Device { .. }) | None => {}
    }
    let class = req
        .extensions()
        .get::<MatchedPath>()
        .and_then(|p| class_of(req.method().as_str(), p.as_str()));
    let tokenless = !is_device(req.extensions());
    let allowed = match class {
        Some(Class::Exempt) => true,
        Some(c) => !tokenless && c.device_allowed(),
        None => false,
    };
    if allowed {
        next.run(req).await
    } else {
        tracing::warn!(
            method = %req.method(), uri = %req.uri(),
            "refused to a remote caller: route class"
        );
        ApiError::new(
            StatusCode::FORBIDDEN,
            "this action is not available from a device",
        )
        .into_response()
    }
}

/// Router fallback: nothing matched. A local caller gets the usual 404; anyone else 403.
pub async fn unmatched(req: Request) -> Response {
    match req.extensions().get::<Caller>() {
        Some(Caller::Local) => StatusCode::NOT_FOUND.into_response(),
        _ => ApiError::new(
            StatusCode::FORBIDDEN,
            "this action is not available from a device",
        )
        .into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `(method, path)` of every `.route(...)` call in `api.rs`'s `router()`.
    fn registered_routes() -> Vec<(String, String)> {
        let src = include_str!("../api.rs");
        let start = src.find("pub fn router(").expect("router fn");
        let end = start + src[start..].find("\n}\n").expect("end of router");
        let body = &src[start..end];
        let mut out = Vec::new();
        let mut rest = body;
        while let Some(i) = rest.find(".route(") {
            let args = &rest[i + ".route(".len()..];
            // Up to the matching close paren.
            let mut depth = 1;
            let mut len = 0;
            for (n, c) in args.char_indices() {
                match c {
                    '(' => depth += 1,
                    ')' => {
                        depth -= 1;
                        if depth == 0 {
                            len = n;
                            break;
                        }
                    }
                    _ => {}
                }
            }
            let call = &args[..len];
            let q1 = call.find('"').expect("route path");
            let q2 = q1 + 1 + call[q1 + 1..].find('"').unwrap();
            let path = &call[q1 + 1..q2];
            let handlers = &call[q2 + 1..];
            for (needle, method) in [
                ("get(", "GET"),
                ("post(", "POST"),
                ("put(", "PUT"),
                ("patch(", "PATCH"),
                ("delete(", "DELETE"),
            ] {
                let mut h = handlers;
                while let Some(j) = h.find(needle) {
                    let before = h[..j].chars().next_back();
                    // `get(` and not `target(`, `forget(`…
                    if !before.is_some_and(|c| c.is_alphanumeric() || c == '_') {
                        out.push((method.to_string(), path.to_string()));
                    }
                    h = &h[j + needle.len()..];
                }
            }
            rest = &args[len..];
        }
        out
    }

    #[test]
    fn the_walk_finds_the_routes() {
        let routes = registered_routes();
        assert!(routes.len() > 100, "{}", routes.len());
        assert!(routes.contains(&("DELETE".into(), "/api/v1/tasks/{key}".into())));
        assert!(routes.contains(&("PUT".into(), "/api/v1/tasks/{key}/file".into())));
    }

    #[test]
    fn every_route_has_a_class_and_every_class_a_route() {
        let routes = registered_routes();
        let missing: Vec<_> = routes
            .iter()
            .filter(|(m, p)| class_of(m, p).is_none())
            .collect();
        assert!(missing.is_empty(), "routes with no class: {missing:?}");
        let orphans: Vec<_> = CLASSES
            .iter()
            .filter(|(m, p, c)| {
                *c != Class::Exempt && !routes.iter().any(|(rm, rp)| rm == m && rp == p)
            })
            .collect();
        assert!(orphans.is_empty(), "rows that match no route: {orphans:?}");
        let mut seen = std::collections::HashSet::new();
        for (m, p, _) in CLASSES {
            assert!(seen.insert((m, p)), "two rows for {m} {p}");
        }
    }

    #[test]
    fn the_classes_follow_the_008_scope_table() {
        for (m, p, c) in [
            ("DELETE", "/api/v1/tasks/{key}", Class::DestructiveConfig),
            ("POST", "/api/v1/asks/{id}/answer", Class::Answer),
            ("POST", "/api/v1/tasks", Class::Launch),
            ("GET", "/api/v1/tasks", Class::Read),
            ("POST", "/hooks/claude", Class::DestructiveConfig),
            ("POST", "/hooks/claude/statusline", Class::DestructiveConfig),
            ("POST", "/hooks/claude/ask", Class::DestructiveConfig),
            ("POST", "/hooks/claude/guard", Class::DestructiveConfig),
            ("PUT", "/api/v1/preferences/{key}", Class::DestructiveConfig),
            ("POST", "/api/v1/projects", Class::DestructiveConfig),
            ("GET", "/api/v1/events", Class::Read),
        ] {
            assert_eq!(class_of(m, p), Some(c), "{m} {p}");
        }
        assert_eq!(class_of("GET", "/api/v1/nope"), None);
        assert_eq!(class_of("TRACE", "/api/v1/tasks"), None);
        assert!(!Class::DestructiveConfig.device_allowed());
        assert!(Class::Launch.device_allowed());
    }
}
