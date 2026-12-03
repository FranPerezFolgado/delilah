//! `POST /tasks/{key}/prs/{id}/checks/rerun`: re-runs one failed GitHub Actions job
//! (spec 025, US2).
//!
//! Stub: answers 501 until the handler is written.

use axum::Json;
use axum::extract::{Path, State};
use serde::Deserialize;

use super::dto::PrView;
use super::not_implemented;
use crate::api::ApiError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct RerunRequest {
    /// The check's name, as the stored snapshot lists it.
    pub name: String,
}

pub async fn rerun(
    State(_app): State<AppState>,
    Path((_key, _id)): Path<(String, i64)>,
    Json(_request): Json<RerunRequest>,
) -> Result<Json<PrView>, ApiError> {
    Err(not_implemented("check rerun"))
}
