//! The Web Push subscription of each paired device (`push_subscriptions`) and the routes
//! that set it: `PUT`/`DELETE /api/v1/push/subscription`, `GET /api/v1/push/vapid`.

use axum::Json;
use axum::extract::State;
use axum::http::{StatusCode, Uri};
use chrono::{DateTime, NaiveTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::api::ApiError;
use crate::auth::caller::DeviceCaller;
use crate::state::AppState;

const MAX_ENDPOINT: usize = 2048;
const MAX_KEY: usize = 512;

fn yes() -> bool {
    true
}

/// Which kinds of inbox event may push. All on until the phone says otherwise.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Kinds {
    #[serde(default = "yes")]
    pub permission: bool,
    #[serde(default = "yes")]
    pub question: bool,
    #[serde(default = "yes")]
    pub plan: bool,
    #[serde(default = "yes")]
    pub done: bool,
    #[serde(default = "yes")]
    pub failed: bool,
}

impl Default for Kinds {
    fn default() -> Self {
        Self {
            permission: true,
            question: true,
            plan: true,
            done: true,
            failed: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Keys {
    pub p256dh: String,
    pub auth: String,
}

/// The body of `PUT /api/v1/push/subscription`.
#[derive(Debug, Clone, Deserialize)]
pub struct SubscriptionBody {
    pub endpoint: String,
    pub keys: Keys,
    #[serde(default)]
    pub kinds: Kinds,
    pub quiet_from: Option<String>,
    pub quiet_to: Option<String>,
}

/// A stored subscription with its device's language.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Subscription {
    pub device_id: String,
    pub lang: String,
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
    pub kinds: Kinds,
    pub quiet_from: Option<NaiveTime>,
    pub quiet_to: Option<NaiveTime>,
}

#[derive(sqlx::FromRow)]
struct Row {
    device_id: String,
    lang: String,
    endpoint: String,
    p256dh: String,
    auth: String,
    kinds: String,
    quiet_from: Option<String>,
    quiet_to: Option<String>,
    expires_at: String,
}

impl Row {
    fn into_subscription(self) -> Subscription {
        Subscription {
            device_id: self.device_id,
            lang: self.lang,
            endpoint: self.endpoint,
            p256dh: self.p256dh,
            auth: self.auth,
            kinds: serde_json::from_str(&self.kinds).unwrap_or_default(),
            quiet_from: self.quiet_from.as_deref().and_then(parse_time),
            quiet_to: self.quiet_to.as_deref().and_then(parse_time),
        }
    }
}

const SELECT: &str = "SELECT s.device_id, d.lang, s.endpoint, s.p256dh, s.auth, s.kinds, \
     s.quiet_from, s.quiet_to, d.expires_at \
     FROM push_subscriptions s JOIN devices d ON d.id = s.device_id \
     WHERE d.revoked_at IS NULL";

pub fn parse_time(s: &str) -> Option<NaiveTime> {
    // `HH:MM` exactly, not the looser forms chrono also takes.
    let (h, m) = s.split_once(':')?;
    if h.len() != 2 || m.len() != 2 {
        return None;
    }
    NaiveTime::from_hms_opt(h.parse().ok()?, m.parse().ok()?, 0)
}

/// A push service the daemon is willing to POST to: the exact host, or any subdomain of it.
pub struct PushHost {
    host: &'static str,
    subdomains: bool,
}

impl PushHost {
    fn matches(&self, host: &str) -> bool {
        host == self.host
            || (self.subdomains
                && host
                    .strip_suffix(self.host)
                    .is_some_and(|p| p.len() > 1 && p.ends_with('.')))
    }
}

/// The only hosts a subscription endpoint may point at (https, port 443). Extend here to
/// support another browser's push service.
pub const PUSH_HOSTS: &[PushHost] = &[
    PushHost {
        host: "fcm.googleapis.com",
        subdomains: false,
    },
    PushHost {
        host: "push.services.mozilla.com",
        subdomains: true,
    },
    PushHost {
        host: "push.apple.com",
        subdomains: true,
    },
    PushHost {
        host: "notify.windows.com",
        subdomains: true,
    },
];

/// Why a body is refused, if it is. The endpoint is a URL the daemon will POST to, so it
/// must be https on a known push service (an allowlist, so no internal address gets in).
pub fn validate(body: &SubscriptionBody) -> Result<(), String> {
    if body.endpoint.len() > MAX_ENDPOINT {
        return Err("the endpoint is too long".into());
    }
    let uri: Uri = body
        .endpoint
        .parse()
        .map_err(|_| "the endpoint is not a URL".to_string())?;
    if uri.scheme_str() != Some("https") {
        return Err("the endpoint must be https".into());
    }
    let host = uri.host().unwrap_or_default().to_ascii_lowercase();
    let authority = uri.authority().map(|a| a.as_str()).unwrap_or_default();
    if authority.contains('@')
        || !matches!(uri.port_u16(), None | Some(443))
        || !PUSH_HOSTS.iter().any(|h| h.matches(&host))
    {
        return Err("the endpoint must be a known push service".into());
    }
    for key in [&body.keys.p256dh, &body.keys.auth] {
        if key.is_empty() || key.len() > MAX_KEY {
            return Err("the subscription keys are missing or too long".into());
        }
    }
    match (&body.quiet_from, &body.quiet_to) {
        (None, None) => {}
        (Some(a), Some(b)) if parse_time(a).is_some() && parse_time(b).is_some() => {}
        _ => return Err("quiet hours need both ends as HH:MM, or neither".into()),
    }
    Ok(())
}

#[derive(Clone)]
pub struct Subscriptions {
    pool: SqlitePool,
}

impl Subscriptions {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    /// Sets the device's subscription, replacing the one it had.
    pub async fn put(&self, device_id: &str, body: &SubscriptionBody) -> sqlx::Result<()> {
        sqlx::query(
            "INSERT INTO push_subscriptions \
             (device_id, endpoint, p256dh, auth, kinds, quiet_from, quiet_to, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?) \
             ON CONFLICT(device_id) DO UPDATE SET endpoint = excluded.endpoint, \
             p256dh = excluded.p256dh, auth = excluded.auth, kinds = excluded.kinds, \
             quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, \
             updated_at = excluded.updated_at",
        )
        .bind(device_id)
        .bind(&body.endpoint)
        .bind(&body.keys.p256dh)
        .bind(&body.keys.auth)
        .bind(serde_json::to_string(&body.kinds).unwrap_or_default())
        .bind(&body.quiet_from)
        .bind(&body.quiet_to)
        .bind(Utc::now().to_rfc3339())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn delete(&self, device_id: &str) -> sqlx::Result<bool> {
        let done = sqlx::query("DELETE FROM push_subscriptions WHERE device_id = ?")
            .bind(device_id)
            .execute(&self.pool)
            .await?;
        Ok(done.rows_affected() > 0)
    }

    /// The device's subscription, if it has one and the device is still valid.
    pub async fn get(&self, device_id: &str) -> sqlx::Result<Option<Subscription>> {
        Ok(self
            .active()
            .await?
            .into_iter()
            .find(|s| s.device_id == device_id))
    }

    /// The subscriptions of the devices that are neither revoked nor expired.
    pub async fn active(&self) -> sqlx::Result<Vec<Subscription>> {
        let rows: Vec<Row> = sqlx::query_as(SELECT).fetch_all(&self.pool).await?;
        let now = Utc::now();
        Ok(rows
            .into_iter()
            .filter(|r| {
                DateTime::parse_from_rfc3339(&r.expires_at)
                    .is_ok_and(|t| t.with_timezone(&Utc) > now)
            })
            .map(Row::into_subscription)
            .collect())
    }
}

fn internal(e: impl std::fmt::Display) -> ApiError {
    ApiError::internal(format!("push subscriptions: {e}"))
}

/// `PUT /api/v1/push/subscription`: device only.
pub async fn put(
    device: DeviceCaller,
    State(app): State<AppState>,
    Json(body): Json<SubscriptionBody>,
) -> Result<StatusCode, ApiError> {
    validate(&body).map_err(ApiError::unprocessable)?;
    app.push_subscriptions()
        .put(&device.id, &body)
        .await
        .map_err(internal)?;
    // Events from now on are news to this phone; the ones already there are not.
    crate::push::send::prime(&app).await;
    Ok(StatusCode::NO_CONTENT)
}

/// `DELETE /api/v1/push/subscription`: device only; a repeat is fine.
pub async fn delete(
    device: DeviceCaller,
    State(app): State<AppState>,
) -> Result<StatusCode, ApiError> {
    app.push_subscriptions()
        .delete(&device.id)
        .await
        .map_err(internal)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
pub struct VapidView {
    pub public_key: String,
}

/// `GET /api/v1/push/vapid`: the public key the browser subscribes with.
pub async fn vapid(State(app): State<AppState>) -> Result<Json<VapidView>, ApiError> {
    let v = crate::push::vapid(&app).map_err(internal)?;
    Ok(Json(VapidView {
        public_key: v.public,
    }))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::store::Store;

    pub(crate) fn body(endpoint: &str) -> SubscriptionBody {
        SubscriptionBody {
            endpoint: endpoint.into(),
            keys: Keys {
                p256dh: "BKey".into(),
                auth: "auth".into(),
            },
            kinds: Kinds::default(),
            quiet_from: None,
            quiet_to: None,
        }
    }

    async fn setup() -> (Store, Subscriptions, String) {
        let store = Store::in_memory().await.unwrap();
        let devices = crate::auth::devices::DeviceStore::new(store.pool.clone());
        let (d, _) = devices.create("phone", "en").await.unwrap();
        let subs = Subscriptions::new(store.pool.clone());
        (store, subs, d.id)
    }

    #[tokio::test]
    async fn put_replaces_and_get_reads_it_back_with_the_device_language() {
        let (_s, subs, id) = setup().await;
        assert!(subs.get(&id).await.unwrap().is_none());
        subs.put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        let mut b = body("https://fcm.googleapis.com/b");
        b.kinds.done = false;
        b.quiet_from = Some("22:00".into());
        b.quiet_to = Some("07:30".into());
        subs.put(&id, &b).await.unwrap();
        let got = subs.get(&id).await.unwrap().unwrap();
        assert_eq!(got.endpoint, "https://fcm.googleapis.com/b");
        assert_eq!(got.lang, "en");
        assert!(!got.kinds.done && got.kinds.failed);
        assert_eq!(got.quiet_from, parse_time("22:00"));
        assert_eq!(got.quiet_to, parse_time("07:30"));
        assert_eq!(subs.active().await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn delete_removes_it_and_a_revoked_device_has_none_active() {
        let (store, subs, id) = setup().await;
        subs.put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        assert!(subs.delete(&id).await.unwrap());
        assert!(!subs.delete(&id).await.unwrap());

        subs.put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        crate::auth::devices::DeviceStore::new(store.pool.clone())
            .revoke(&id)
            .await
            .unwrap();
        assert!(subs.active().await.unwrap().is_empty());
        assert!(subs.get(&id).await.unwrap().is_none());
    }

    #[test]
    fn the_endpoint_must_be_a_public_https_host() {
        for good in [
            "https://fcm.googleapis.com/fcm/send/abc",
            "https://FCM.Googleapis.com/fcm/send/abc",
            "https://updates.push.services.mozilla.com/wpush/v2/abc",
            "https://web.push.apple.com/abc",
            "https://api.push.apple.com:443/abc",
            "https://wns2-par02p.notify.windows.com/w/?token=abc",
        ] {
            assert!(validate(&body(good)).is_ok(), "{good}");
        }
        for bad in [
            "http://fcm.googleapis.com/a",
            "https://127.0.0.1/a",
            "https://127.1/a",
            "https://[::1]/a",
            "https://localhost/a",
            "https://localhost./a",
            "https://127.0.0.1.nip.io/a",
            "https://fcm.googleapis.com:8443/a",
            "https://fcm.googleapis.com@evil.com/a",
            "https://fcm.googleapis.com.evil.com/a",
            "https://fcm.googleapis.com./a",
            "https://evilpush.apple.com.x/a",
            "https://notpush.apple.com/a",
            "https://intranet/a",
            "https://printer.local/a",
            "not a url",
        ] {
            assert!(validate(&body(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn quiet_hours_come_in_pairs_of_hh_mm() {
        let mut b = body("https://fcm.googleapis.com/a");
        b.quiet_from = Some("22:00".into());
        assert!(validate(&b).is_err());
        b.quiet_to = Some("7:30".into());
        assert!(validate(&b).is_err());
        b.quiet_to = Some("07:30".into());
        assert!(validate(&b).is_ok());
        b.keys.auth = String::new();
        assert!(validate(&b).is_err());
    }

    #[test]
    fn kinds_missing_from_the_body_stay_on() {
        let k: Kinds = serde_json::from_str(r#"{"done":false}"#).unwrap();
        assert!(!k.done && k.permission && k.question && k.plan && k.failed);
    }
}
