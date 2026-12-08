//! Face ID passkey of a paired device (spec 018, FR-051): WebAuthn register and verify
//! ceremonies, one passkey per device. The relying party id is the tailnet name and the
//! origin `https://<tailnet>`. A verified assertion only unlocks the phone's UI; the device
//! token is never gated by it.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use axum::Json;
use axum::extract::State;
use serde_json::{Value, json};
use webauthn_rs::prelude::{
    PasskeyAuthentication, PasskeyRegistration, PublicKeyCredential, RegisterPublicKeyCredential,
    Url, Uuid, Webauthn, WebauthnBuilder,
};

use crate::api::ApiError;
use crate::auth::caller::DeviceCaller;
use crate::state::AppState;

/// How long a started ceremony waits for its finish.
const CEREMONY_TTL: Duration = Duration::from_secs(300);
/// Open ceremonies kept at once; the oldest goes first.
const MAX_OPEN: usize = 64;

/// Ceremonies started and not finished, per device (in memory: they are short-lived).
#[derive(Default)]
pub struct Ceremonies {
    register: Mutex<HashMap<String, (Instant, PasskeyRegistration)>>,
    verify: Mutex<HashMap<String, (Instant, PasskeyAuthentication)>>,
}

fn put<T>(map: &Mutex<HashMap<String, (Instant, T)>>, device: &str, value: T) {
    let mut map = map.lock().unwrap_or_else(PoisonError::into_inner);
    map.retain(|_, (at, _)| at.elapsed() < CEREMONY_TTL);
    if map.len() >= MAX_OPEN
        && let Some(oldest) = map
            .iter()
            .min_by_key(|(_, (at, _))| *at)
            .map(|(k, _)| k.clone())
    {
        map.remove(&oldest);
    }
    map.insert(device.to_string(), (Instant::now(), value));
}

/// Takes the ceremony out: a finish, right or wrong, spends it.
fn take<T>(map: &Mutex<HashMap<String, (Instant, T)>>, device: &str) -> Option<T> {
    let (at, value) = map
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .remove(device)?;
    (at.elapsed() < CEREMONY_TTL).then_some(value)
}

/// The WebAuthn relying party of the tailnet name; refused while mobile access is off.
fn relying_party(state: &AppState) -> Result<Webauthn, ApiError> {
    let config = state.mobile_config();
    let host = match config.tailnet_host.as_deref() {
        Some(h) if config.enabled && !h.is_empty() => h.to_ascii_lowercase(),
        _ => {
            return Err(ApiError::conflict(
                "mobile access is off or has no tailnet name",
            ));
        }
    };
    let origin = Url::parse(&format!("https://{host}"))
        .map_err(|_| ApiError::conflict("the tailnet name is not a valid host"))?;
    WebauthnBuilder::new(&host, &origin)
        .and_then(|b| b.rp_name("Delilah").build())
        .map_err(|e| ApiError::conflict(format!("passkeys are not available here: {e}")))
}

fn user_id(device: &str) -> Uuid {
    // Device ids are v4 uuids; the fallback only keeps a stray id stable.
    Uuid::parse_str(device).unwrap_or_else(|_| {
        let mut bytes = [0u8; 16];
        for (i, b) in device.bytes().enumerate() {
            bytes[i % 16] ^= b;
        }
        Uuid::from_bytes(bytes)
    })
}

async fn stored(
    state: &AppState,
    device: &str,
) -> Result<Option<webauthn_rs::prelude::Passkey>, ApiError> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT credential FROM device_passkeys WHERE device_id = ?")
            .bind(device)
            .fetch_optional(&state.store.pool)
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?;
    Ok(row.and_then(|(c,)| serde_json::from_str(&c).ok()))
}

async fn save(
    state: &AppState,
    device: &str,
    passkey: &webauthn_rs::prelude::Passkey,
    keep_created: bool,
) -> Result<(), ApiError> {
    let json = serde_json::to_string(passkey).map_err(|e| ApiError::internal(e.to_string()))?;
    let sql = if keep_created {
        "UPDATE device_passkeys SET credential = ? WHERE device_id = ?"
    } else {
        "INSERT INTO device_passkeys (credential, device_id, created_at) VALUES (?, ?, ?) \
         ON CONFLICT(device_id) DO UPDATE SET credential = excluded.credential, \
         created_at = excluded.created_at"
    };
    let q = sqlx::query(sql).bind(json).bind(device);
    let q = if keep_created {
        q
    } else {
        q.bind(chrono::Utc::now().to_rfc3339())
    };
    q.execute(&state.store.pool)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    Ok(())
}

fn to_value<T: serde::Serialize>(v: &T) -> Result<Json<Value>, ApiError> {
    serde_json::to_value(v)
        .map(Json)
        .map_err(|e| ApiError::internal(e.to_string()))
}

/// `POST /api/v1/passkey/register/start`: the creation options for this device's passkey.
pub async fn register_start(
    State(state): State<AppState>,
    device: DeviceCaller,
) -> Result<Json<Value>, ApiError> {
    let rp = relying_party(&state)?;
    let existing = stored(&state, &device.id).await?;
    let exclude = existing.map(|p| vec![p.cred_id().clone()]);
    let (options, reg) = rp
        .start_passkey_registration(user_id(&device.id), &device.name, &device.name, exclude)
        .map_err(|e| ApiError::internal(e.to_string()))?;
    put(&state.passkeys.register, &device.id, reg);
    to_value(&options)
}

/// `POST /api/v1/passkey/register/finish`: checks the attestation and stores the passkey,
/// replacing the device's previous one.
pub async fn register_finish(
    State(state): State<AppState>,
    device: DeviceCaller,
    Json(credential): Json<RegisterPublicKeyCredential>,
) -> Result<Json<Value>, ApiError> {
    let rp = relying_party(&state)?;
    let reg = take(&state.passkeys.register, &device.id)
        .ok_or_else(|| ApiError::conflict("no registration is open for this device"))?;
    let passkey = rp
        .finish_passkey_registration(&credential, &reg)
        .map_err(|e| ApiError::bad_request(format!("the passkey was refused: {e}")))?;
    save(&state, &device.id, &passkey, false).await?;
    Ok(Json(json!({ "ok": true })))
}

/// `POST /api/v1/passkey/verify/start`: the assertion challenge; 409 with no passkey.
pub async fn verify_start(
    State(state): State<AppState>,
    device: DeviceCaller,
) -> Result<Json<Value>, ApiError> {
    let rp = relying_party(&state)?;
    let passkey = stored(&state, &device.id)
        .await?
        .ok_or_else(|| ApiError::conflict("this device has no passkey"))?;
    let (options, auth) = rp
        .start_passkey_authentication(&[passkey])
        .map_err(|e| ApiError::internal(e.to_string()))?;
    put(&state.passkeys.verify, &device.id, auth);
    to_value(&options)
}

/// `POST /api/v1/passkey/verify/finish`: `{ok: true}` when the assertion is valid. 400 when
/// it is not.
pub async fn verify_finish(
    State(state): State<AppState>,
    device: DeviceCaller,
    Json(credential): Json<PublicKeyCredential>,
) -> Result<Json<Value>, ApiError> {
    let rp = relying_party(&state)?;
    let auth = take(&state.passkeys.verify, &device.id)
        .ok_or_else(|| ApiError::conflict("no verification is open for this device"))?;
    let result = rp
        .finish_passkey_authentication(&credential, &auth)
        .map_err(|e| ApiError::bad_request(format!("the assertion was refused: {e}")))?;
    // Keep the signature counter current so a cloned authenticator is noticed.
    if let Some(mut passkey) = stored(&state, &device.id).await?
        && passkey.update_credential(&result) == Some(true)
    {
        save(&state, &device.id, &passkey, true).await?;
    }
    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use axum::Router;
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use crate::api::router;
    use crate::auth::caller::MobileConfig;
    use crate::state::AppState;

    const TAILNET: &str = "mac.tail1.ts.net";

    async fn setup(enabled: bool) -> (AppState, Router, String) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-passkey-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(crate::store::Store::in_memory().await.unwrap(), config);
        state.set_mobile_config(MobileConfig {
            enabled,
            tailnet_host: Some(TAILNET.into()),
        });
        let (_, token) = state.devices.create("phone", "es").await.unwrap();
        let app = router(state.clone());
        (state, app, token)
    }

    async fn call(
        app: &Router,
        token: Option<&str>,
        uri: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut req = Request::builder().method("POST").uri(uri);
        if let Some(t) = token {
            req = req
                .header("host", TAILNET)
                .header("authorization", format!("Bearer {t}"));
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
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    #[tokio::test]
    async fn register_start_offers_options_for_the_tailnet_host() {
        let (_, app, token) = setup(true).await;
        let (s, v) = call(&app, Some(&token), "/api/v1/passkey/register/start", None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["publicKey"]["rp"]["id"], TAILNET);
        assert!(v["publicKey"]["challenge"].as_str().unwrap().len() > 20);
    }

    #[tokio::test]
    async fn no_relying_party_while_mobile_access_is_off_or_unnamed() {
        let (state, _, _) = setup(true).await;
        assert!(super::relying_party(&state).is_ok());
        state.set_mobile_config(MobileConfig {
            enabled: false,
            tailnet_host: Some(TAILNET.into()),
        });
        assert!(super::relying_party(&state).is_err());
        state.set_mobile_config(MobileConfig {
            enabled: true,
            tailnet_host: None,
        });
        assert!(super::relying_party(&state).is_err());
    }

    #[tokio::test]
    async fn verify_start_needs_a_registered_passkey() {
        let (_, app, token) = setup(true).await;
        let (s, _) = call(&app, Some(&token), "/api/v1/passkey/verify/start", None).await;
        assert_eq!(s, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn finishing_without_starting_or_with_junk_is_refused() {
        let (_, app, token) = setup(true).await;
        let junk = json!({"id": "x", "rawId": "eA", "type": "public-key",
            "response": {"attestationObject": "eA", "clientDataJSON": "eA"}});
        let (s, _) = call(
            &app,
            Some(&token),
            "/api/v1/passkey/register/finish",
            Some(junk.clone()),
        )
        .await;
        assert_eq!(s, StatusCode::CONFLICT, "no ceremony open");
        call(&app, Some(&token), "/api/v1/passkey/register/start", None).await;
        let (s, _) = call(
            &app,
            Some(&token),
            "/api/v1/passkey/register/finish",
            Some(junk.clone()),
        )
        .await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        // The failed finish spent the ceremony.
        let (s, _) = call(
            &app,
            Some(&token),
            "/api/v1/passkey/register/finish",
            Some(junk),
        )
        .await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, _) = call(
            &app,
            Some(&token),
            "/api/v1/passkey/register/finish",
            Some(json!({"nope": 1})),
        )
        .await;
        assert!(s.is_client_error());
    }

    #[tokio::test]
    async fn a_local_caller_has_no_passkey_routes() {
        let (_, app, _) = setup(true).await;
        for uri in [
            "/api/v1/passkey/register/start",
            "/api/v1/passkey/verify/start",
        ] {
            let (s, _) = call(&app, None, uri, None).await;
            assert_eq!(s, StatusCode::NOT_FOUND, "{uri}");
        }
    }

    #[tokio::test]
    async fn the_passkey_goes_with_its_device() {
        let (state, _, _) = setup(true).await;
        let (dev, _) = state.devices.create("tablet", "es").await.unwrap();
        sqlx::query("INSERT INTO device_passkeys (device_id, credential, created_at) VALUES (?, '{}', 'now')")
            .bind(&dev.id)
            .execute(&state.store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM devices WHERE id = ?")
            .bind(&dev.id)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let n: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM device_passkeys")
            .fetch_one(&state.store.pool)
            .await
            .unwrap();
        assert_eq!(n.0, 0);
    }

    #[test]
    fn ceremonies_are_spent_on_take_and_capped() {
        let map = std::sync::Mutex::new(std::collections::HashMap::new());
        super::put(&map, "a", 1u8);
        assert_eq!(super::take(&map, "a"), Some(1));
        assert_eq!(super::take(&map, "a"), None);
        for i in 0..(super::MAX_OPEN + 10) {
            super::put(&map, &format!("d{i}"), 0u8);
        }
        assert!(map.lock().unwrap().len() <= super::MAX_OPEN);
    }
}
