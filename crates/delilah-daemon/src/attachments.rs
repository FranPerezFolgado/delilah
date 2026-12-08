//! `POST /api/v1/tasks/{key}/attachments`: an image the phone attaches to a task, stored in
//! the task's workspace for the agent to read. Mounted by `api.rs`.
//!
//! The body is the raw image (not multipart: the daemon has no multipart parser). The type
//! is decided by the first bytes, never by the content type or the name the client says.

use std::path::Path;

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path as UrlPath, State};
use delilah_core::TaskKey;
use serde_json::{Value, json};

use crate::api::ApiError;
use crate::state::AppState;
use crate::store::StoreError;

/// The most an attachment may weigh.
pub const MAX_BYTES: usize = 10 * 1024 * 1024;

/// Where attachments live inside a workspace.
const DIR: &str = ".delilah/attachments";

/// The extension for an image by its magic bytes: png, jpeg, heic or webp.
fn sniff(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("png");
    }
    if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("jpg");
    }
    if b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        return Some("webp");
    }
    if b.len() >= 12
        && &b[4..8] == b"ftyp"
        && matches!(
            &b[8..12],
            b"heic" | b"heix" | b"hevc" | b"hevx" | b"heim" | b"heis" | b"mif1" | b"msf1"
        )
    {
        return Some("heic");
    }
    None
}

/// Keeps the attachments folder out of git: one line in the repo's `info/exclude`.
fn exclude_from_git(ws: &Path) {
    let out = std::process::Command::new("git")
        .arg("-C")
        .arg(ws)
        .args(["rev-parse", "--git-path", "info/exclude"])
        .output();
    let Ok(out) = out.map_err(|e| tracing::warn!("cannot find info/exclude: {e}")) else {
        return;
    };
    if !out.status.success() {
        return;
    }
    let rel = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let file = ws.join(rel);
    let line = format!("/{DIR}/");
    let current = std::fs::read_to_string(&file).unwrap_or_default();
    if current.lines().any(|l| l == line) {
        return;
    }
    if let Some(parent) = file.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let sep = if current.is_empty() || current.ends_with('\n') {
        ""
    } else {
        "\n"
    };
    if let Err(e) = std::fs::write(&file, format!("{current}{sep}{line}\n")) {
        tracing::warn!("cannot exclude the attachments from git: {e}");
    }
}

pub async fn upload(
    State(app): State<AppState>,
    UrlPath(key): UrlPath<String>,
    body: Bytes,
) -> Result<(axum::http::StatusCode, Json<Value>), ApiError> {
    let key = TaskKey::new(key);
    if app.store.get_task(&key).await?.is_none() {
        return Err(StoreError::NotFound(key).into());
    }
    if body.len() > MAX_BYTES {
        return Err(ApiError::too_large("the file is over 10 MB"));
    }
    let ext = sniff(&body)
        .ok_or_else(|| ApiError::unsupported_type("only png, jpeg, heic and webp images"))?;
    let (_, ws) =
        app.store.workspace(&key).await?.ok_or_else(|| {
            ApiError::conflict(format!("{key} has no workspace to keep the file in"))
        })?;
    let dir = ws.path.join(DIR);
    let file = dir.join(format!("{}.{ext}", uuid::Uuid::new_v4()));
    let path = file.clone();
    let root = ws.path.clone();
    tokio::task::spawn_blocking(move || -> std::io::Result<()> {
        std::fs::create_dir_all(path.parent().unwrap_or(&root))?;
        std::fs::write(&path, &body)?;
        exclude_from_git(&root);
        Ok(())
    })
    .await
    .map_err(|e| ApiError::internal(e.to_string()))?
    .map_err(|e| ApiError::internal(e.to_string()))?;
    Ok((
        axum::http::StatusCode::CREATED,
        Json(json!({ "path": file.to_string_lossy() })),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Config;
    use crate::store::Store;
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use delilah_core::{ProjectKind, Task};
    use delilah_git::Workspace;
    use tower::ServiceExt;

    const PNG: [u8; 12] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];

    #[test]
    fn sniff_knows_the_four_types_and_nothing_else() {
        assert_eq!(sniff(&PNG), Some("png"));
        assert_eq!(sniff(&[0xFF, 0xD8, 0xFF, 0xE0, 0]), Some("jpg"));
        assert_eq!(sniff(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
        assert_eq!(sniff(b"\0\0\0\x18ftypheic\0\0\0\0"), Some("heic"));
        assert_eq!(sniff(b"GIF89a......."), None);
        assert_eq!(sniff(b"#!/bin/sh\nrm -rf /"), None);
        assert_eq!(sniff(b""), None);
    }

    async fn setup() -> (axum::Router, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("delilah-att-{}", uuid::Uuid::new_v4()));
        let ws = dir.join("ws");
        std::fs::create_dir_all(&ws).unwrap();
        let init = std::process::Command::new("git")
            .arg("-C")
            .arg(&ws)
            .args(["init", "-q"])
            .status()
            .unwrap();
        assert!(init.success());
        let store = Store::in_memory().await.unwrap();
        let key = TaskKey::new("LIBRE-1");
        store
            .create_task(&Task::new(key.clone(), "t", "project"))
            .await
            .unwrap();
        let workspace = Workspace {
            path: ws,
            branch: String::new(),
            kind: ProjectKind::Repo,
            submodules: Vec::new(),
        };
        store.save_workspace(&key, &dir, &workspace).await.unwrap();
        let config = Config {
            home: dir.join("home"),
            ..Config::test_defaults()
        };
        (crate::api::router(AppState::new(store, config)), dir)
    }

    async fn post(app: &axum::Router, key: &str, body: Vec<u8>) -> (StatusCode, Value) {
        let req = Request::post(format!("/api/v1/tasks/{key}/attachments"))
            .header("content-type", "application/octet-stream")
            .body(Body::from(body))
            .unwrap();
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

    #[tokio::test]
    async fn an_image_is_stored_in_the_workspace_and_kept_out_of_git() {
        let (app, dir) = setup().await;
        let (status, body) = post(&app, "LIBRE-1", PNG.to_vec()).await;
        assert_eq!(status, StatusCode::CREATED);
        let path = std::path::PathBuf::from(body["path"].as_str().unwrap());
        assert!(path.starts_with(dir.join("ws/.delilah/attachments")));
        assert_eq!(std::fs::read(&path).unwrap(), PNG);
        let status = std::process::Command::new("git")
            .arg("-C")
            .arg(dir.join("ws"))
            .args(["check-ignore", "-q"])
            .arg(&path)
            .status()
            .unwrap();
        assert!(status.success(), "the attachment is ignored by git");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn other_types_are_415_big_files_413_unknown_tasks_404() {
        let (app, dir) = setup().await;
        let (status, _) = post(&app, "LIBRE-1", b"<?php echo 1;".to_vec()).await;
        assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
        let mut big = PNG.to_vec();
        big.resize(MAX_BYTES + 1, 0);
        let (status, _) = post(&app, "LIBRE-1", big).await;
        assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
        let (status, _) = post(&app, "NOPE-1", PNG.to_vec()).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert!(!dir.join("ws/.delilah").exists());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
