//! `POST /tasks/{key}/review-comments`: the person's line comments on the diff, sent to
//! the task's primary session as one prompt (spec 025, US1). Not posted to GitHub.
//!
//! Stub: answers 501 until the handler is written.

use axum::extract::{Path, State};
use serde::Deserialize;

use super::not_implemented;
use crate::api::ApiError;
use crate::state::AppState;

/// Which side of the diff a comment is on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Add,
    Del,
    Ctx,
}

#[derive(Debug, Deserialize)]
pub struct ReviewComment {
    pub file: String,
    pub line: u32,
    pub side: Side,
    pub text: String,
}

#[derive(Debug, Deserialize)]
pub struct ReviewRequest {
    pub comments: Vec<ReviewComment>,
}

pub async fn send(
    State(_app): State<AppState>,
    Path(_key): Path<String>,
    axum::Json(_request): axum::Json<ReviewRequest>,
) -> Result<axum::http::StatusCode, ApiError> {
    Err(not_implemented("review comments"))
}
