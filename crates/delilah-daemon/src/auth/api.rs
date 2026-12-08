//! Devices API (spec 018): open a pairing (desktop), redeem it (the phone, no token yet),
//! list and revoke devices (desktop). Only the redeem is reachable without a token; the
//! class table keeps the rest from a device. The redeem body (code, secret) is never logged.

use std::time::Instant;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::auth::pairing::{Credential, RedeemOutcome, source_key};
use crate::state::AppState;

#[derive(Serialize)]
pub struct PairingOffer {
    code: String,
    qr_url: String,
    expires_at: DateTime<Utc>,
}

/// `POST /api/v1/devices/pairing`: opens a pairing, closing the previous one.
pub async fn start_pairing(State(app): State<AppState>) -> Result<Json<PairingOffer>, ApiError> {
    let mobile = app.mobile_config();
    let host = match (mobile.enabled, mobile.tailnet_host) {
        (true, Some(host)) => host,
        _ => {
            return Err(ApiError::bad_request(
                "turn on mobile access and set the tailnet name first",
            ));
        }
    };
    let started = app
        .pairings
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .start(Instant::now());
    let expires_at = Utc::now()
        + chrono::Duration::from_std(started.expires_in).unwrap_or(chrono::Duration::minutes(5));
    Ok(Json(PairingOffer {
        qr_url: format!("https://{host}/m/#pair={}", started.secret),
        code: started.code,
        expires_at,
    }))
}

#[derive(Deserialize)]
pub struct PairBody {
    code: Option<String>,
    secret: Option<String>,
    name: String,
    #[serde(default)]
    lang: Option<String>,
}

#[derive(Serialize)]
pub struct Paired {
    device_id: String,
    token: String,
}

/// `POST /api/v1/devices/pair`: exchanges a code or the QR secret for a device token.
pub async fn pair(
    State(app): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<PairBody>,
) -> Result<Json<Paired>, ApiError> {
    let name = body.name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err(ApiError::bad_request("name must be 1 to 80 characters"));
    }
    let lang = match body.lang.as_deref() {
        None | Some("") => "en",
        Some(l @ ("en" | "es")) => l,
        Some(_) => return Err(ApiError::bad_request("lang must be en or es")),
    };
    let cred = match (&body.code, &body.secret) {
        (Some(c), None) => Credential::Code(c),
        (None, Some(s)) => Credential::Secret(s),
        _ => return Err(ApiError::bad_request("send either code or secret")),
    };
    let header = |n: &str| headers.get(n).and_then(|v| v.to_str().ok());
    let source = source_key(header("tailscale-user-login"), header("x-forwarded-for"));
    let outcome = app
        .pairings
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .redeem(Instant::now(), &source, cred);
    match outcome {
        RedeemOutcome::Paired => {}
        RedeemOutcome::Invalid => {
            tracing::warn!(source, "pairing refused: wrong or expired");
            return Err(ApiError::new(
                StatusCode::UNAUTHORIZED,
                "wrong or expired pairing code",
            ));
        }
        RedeemOutcome::RateLimited => {
            tracing::warn!(source, "pairing refused: rate limit");
            return Err(ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "too many attempts; wait a minute",
            ));
        }
    }
    let (device, token) = app
        .devices
        .create(name, lang)
        .await
        .map_err(|e| ApiError::internal(format!("could not save the device: {e}")))?;
    tracing::info!(device = %device.id, "device paired");
    Ok(Json(Paired {
        device_id: device.id,
        token,
    }))
}

#[derive(Serialize)]
pub struct DeviceView {
    id: String,
    name: String,
    created_at: String,
    last_seen_at: Option<String>,
    expires_at: String,
}

/// `GET /api/v1/devices`.
pub async fn list(State(app): State<AppState>) -> Result<Json<Vec<DeviceView>>, ApiError> {
    let devices = app
        .devices
        .list()
        .await
        .map_err(|e| ApiError::internal(format!("could not list devices: {e}")))?;
    Ok(Json(
        devices
            .into_iter()
            .map(|d| DeviceView {
                id: d.id,
                name: d.name,
                created_at: d.created_at,
                last_seen_at: d.last_seen_at,
                expires_at: d.expires_at,
            })
            .collect(),
    ))
}

/// `DELETE /api/v1/devices/{id}`: its token stops working at once.
pub async fn revoke(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    match app.devices.revoke(&id).await {
        Ok(true) => Ok(StatusCode::NO_CONTENT),
        Ok(false) => Err(ApiError::not_found("no such device")),
        Err(e) => Err(ApiError::internal(format!(
            "could not revoke the device: {e}"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use axum::Router;
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::api::router;
    use crate::store::Store;

    const TAILNET: &str = "mac.tail1.ts.net";

    async fn setup() -> (AppState, Router) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-auth-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        state.set_mobile_config(crate::auth::caller::MobileConfig {
            enabled: true,
            tailnet_host: Some(TAILNET.into()),
        });
        let app = router(state.clone());
        (state, app)
    }

    async fn call(
        app: &Router,
        method: &str,
        uri: &str,
        headers: &[(&str, &str)],
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(uri);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let body = match body {
            Some(j) => {
                req = req.header("content-type", "application/json");
                Body::from(j.to_string())
            }
            None => Body::empty(),
        };
        let res = app.clone().oneshot(req.body(body).unwrap()).await.unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let v = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, v)
    }

    async fn offer(app: &Router) -> Value {
        let (s, v) = call(app, "POST", "/api/v1/devices/pairing", &[], None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        v
    }

    #[tokio::test]
    async fn pairing_gives_code_qr_and_expiry() {
        let (_, app) = setup().await;
        let v = offer(&app).await;
        assert_eq!(v["code"].as_str().unwrap().len(), 6);
        let qr = v["qr_url"].as_str().unwrap();
        assert!(
            qr.starts_with(&format!("https://{TAILNET}/m/#pair=")),
            "{qr}"
        );
        let exp: DateTime<Utc> = v["expires_at"].as_str().unwrap().parse().unwrap();
        let left = (exp - Utc::now()).num_seconds();
        assert!((290..=300).contains(&left), "{left}");
    }

    #[tokio::test]
    async fn pairing_needs_mobile_on() {
        let (state, app) = setup().await;
        state.set_mobile_config(Default::default());
        let (s, _) = call(&app, "POST", "/api/v1/devices/pairing", &[], None).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn redeem_by_code_then_the_token_works_and_the_code_is_spent() {
        let (_, app) = setup().await;
        let code = offer(&app).await["code"].as_str().unwrap().to_string();
        let body = json!({"code": code, "name": "iPhone", "lang": "es"});
        let h = [("host", TAILNET)];
        let (s, v) = call(&app, "POST", "/api/v1/devices/pair", &h, Some(body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        let token = v["token"].as_str().unwrap();
        assert!(token.starts_with("dlh_"));
        assert!(v["device_id"].as_str().is_some());
        let auth = format!("Bearer {token}");
        let (s, _) = call(
            &app,
            "GET",
            "/api/v1/health",
            &[("host", TAILNET), ("authorization", &auth)],
            None,
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", "/api/v1/devices/pair", &h, Some(body)).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn redeem_by_secret() {
        let (_, app) = setup().await;
        let qr = offer(&app).await["qr_url"].as_str().unwrap().to_string();
        let secret = qr.split("#pair=").nth(1).unwrap();
        let (s, _) = call(
            &app,
            "POST",
            "/api/v1/devices/pair",
            &[("host", TAILNET)],
            Some(json!({"secret": secret, "name": "iPad"})),
        )
        .await;
        assert_eq!(s, StatusCode::OK);
    }

    #[tokio::test]
    async fn redeem_rejects_bad_input_and_wrong_credentials() {
        let (_, app) = setup().await;
        let code = offer(&app).await["code"].as_str().unwrap().to_string();
        let h = [("host", TAILNET)];
        for body in [
            json!({"name": "x"}),
            json!({"code": code, "secret": "s", "name": "x"}),
            json!({"code": code, "name": "  "}),
            json!({"code": code, "name": "x", "lang": "fr"}),
        ] {
            let (s, _) = call(&app, "POST", "/api/v1/devices/pair", &h, Some(body)).await;
            assert_eq!(s, StatusCode::BAD_REQUEST);
        }
        let wrong = if code == "000000" { "000001" } else { "000000" };
        let (s, _) = call(
            &app,
            "POST",
            "/api/v1/devices/pair",
            &h,
            Some(json!({"code": wrong, "name": "x"})),
        )
        .await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn redeem_is_rate_limited_per_source() {
        let (_, app) = setup().await;
        let h = [("host", TAILNET), ("tailscale-user-login", "a@x")];
        let mut last = StatusCode::OK;
        for _ in 0..6 {
            let (s, _) = call(
                &app,
                "POST",
                "/api/v1/devices/pair",
                &h,
                Some(json!({"code": "123456", "name": "x"})),
            )
            .await;
            last = s;
        }
        assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
    }

    #[tokio::test]
    async fn list_and_revoke_from_the_desktop() {
        let (state, app) = setup().await;
        let (d, token) = state.devices.create("phone", "en").await.unwrap();
        let (s, v) = call(&app, "GET", "/api/v1/devices", &[], None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v[0]["id"], d.id.as_str());
        assert_eq!(v[0]["name"], "phone");
        assert!(v[0].get("token").is_none() && v[0].get("token_hash").is_none());
        let auth = format!("Bearer {token}");
        let dh = [("host", TAILNET), ("authorization", auth.as_str())];
        let (s, _) = call(&app, "GET", "/api/v1/health", &dh, None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(
            &app,
            "DELETE",
            &format!("/api/v1/devices/{}", d.id),
            &[],
            None,
        )
        .await;
        assert_eq!(s, StatusCode::NO_CONTENT);
        let (s, _) = call(&app, "GET", "/api/v1/health", &dh, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        let (s, _) = call(
            &app,
            "DELETE",
            &format!("/api/v1/devices/{}", d.id),
            &[],
            None,
        )
        .await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn a_device_cannot_pair_list_or_revoke() {
        let (state, app) = setup().await;
        let (d, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = format!("Bearer {token}");
        let dh = [("host", TAILNET), ("authorization", auth.as_str())];
        for (m, u) in [
            ("POST", "/api/v1/devices/pairing".to_string()),
            ("GET", "/api/v1/devices".to_string()),
            ("DELETE", format!("/api/v1/devices/{}", d.id)),
        ] {
            let (s, _) = call(&app, m, &u, &dh, None).await;
            assert_eq!(s, StatusCode::FORBIDDEN, "{m} {u}");
        }
        // Without a token the same routes are a 401, never reachable.
        let (s, _) = call(&app, "GET", "/api/v1/devices", &[("host", TAILNET)], None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
    }

    #[test]
    fn the_redeem_body_is_not_logged() {
        let src = include_str!("api.rs");
        let handler = &src[src.find("pub async fn pair(").unwrap()..];
        let handler = &handler[..handler.find("pub struct DeviceView").unwrap()];
        for needle in ["body.code", "body.secret", "{:?}", "{body"] {
            for line in handler.lines().filter(|l| l.contains("tracing::")) {
                assert!(!line.contains(needle), "{line}");
            }
        }
    }
}
