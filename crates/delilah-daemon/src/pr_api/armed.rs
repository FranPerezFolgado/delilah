//! `PUT` and `DELETE /tasks/{key}/prs/{id}/merge-when-green`: a person arms or cancels
//! "merge when green" on one PR (spec 025, US3). The watcher that fires it lives with the
//! PR loop.
//!
//! Stub: both answer 501 until the handlers are written.

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use serde::Deserialize;

use super::dto::PrView;
use super::not_implemented;
use crate::api::ApiError;
use crate::pr_types::MergeMethod;
use crate::state::AppState;

#[derive(Debug, Deserialize, Default)]
pub struct ArmRequest {
    /// The merge method; the task's default when absent. The body itself may be empty.
    #[serde(default)]
    pub method: Option<MergeMethod>,
}

pub async fn arm(
    State(_app): State<AppState>,
    Path((_key, _id)): Path<(String, i64)>,
    _body: Bytes,
) -> Result<Json<PrView>, ApiError> {
    Err(not_implemented("merge when green"))
}

pub async fn disarm(
    State(_app): State<AppState>,
    Path((_key, _id)): Path<(String, i64)>,
) -> Result<Json<PrView>, ApiError> {
    Err(not_implemented("merge when green"))
}
