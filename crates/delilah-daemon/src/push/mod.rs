//! Web Push to the paired phones (spec 018, FR-030/031): the VAPID key pair (`keys`), each
//! device's subscription and its routes (`subscriptions`), and the sender hooked on inbox
//! events (`send`).

use std::collections::HashSet;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::Serialize;
use web_push::{
    ContentEncoding, HyperWebPushClient, SubscriptionInfo, Urgency, VapidSignatureBuilder,
    WebPushClient, WebPushError, WebPushMessage, WebPushMessageBuilder,
};

use crate::state::AppState;

pub mod keys;
pub mod send;
pub mod subscriptions;

use keys::Vapid;
use subscriptions::Subscription;

/// What the phone's service worker gets: no content of the work, only where to go.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Payload {
    pub title: String,
    pub tag: String,
    pub url: String,
    /// How many things wait on the user.
    pub badge: u32,
}

/// How a delivery ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Delivery {
    Sent,
    /// The push service answered 404 or 410: the subscription is dead.
    Gone,
    Failed(String),
}

pub type DeliverFuture<'a> = Pin<Box<dyn Future<Output = Delivery> + Send + 'a>>;

/// Sends one payload to one subscription; tests put a recorder in its place.
pub trait Deliver: Send + Sync {
    fn deliver<'a>(
        &'a self,
        sub: &'a Subscription,
        payload: &'a Payload,
        vapid: &'a Vapid,
    ) -> DeliverFuture<'a>;
}

/// The VAPID contact the push services see. They only need it to look like one.
const VAPID_SUBJECT: &str = "mailto:delilah@example.com";
const SEND_TIMEOUT: Duration = Duration::from_secs(5);
/// How long a push service keeps a message for a phone that is off.
const TTL_SECS: u32 = 3600;

/// The encrypted, signed request for a payload.
pub fn build_message(
    sub: &Subscription,
    payload: &Payload,
    vapid: &Vapid,
) -> Result<WebPushMessage, WebPushError> {
    let info = SubscriptionInfo::new(&sub.endpoint, &sub.p256dh, &sub.auth);
    let mut signature = VapidSignatureBuilder::from_base64(&vapid.private, &info)?;
    signature.add_claim("sub", VAPID_SUBJECT);
    let body = serde_json::to_vec(payload).map_err(|_| WebPushError::Unspecified)?;
    let mut message = WebPushMessageBuilder::new(&info);
    message.set_payload(ContentEncoding::Aes128Gcm, &body);
    message.set_vapid_signature(signature.build()?);
    message.set_ttl(TTL_SECS);
    message.set_urgency(Urgency::High);
    message.build()
}

/// The real thing: `web-push`'s hyper client.
struct Real(HyperWebPushClient);

impl Deliver for Real {
    fn deliver<'a>(
        &'a self,
        sub: &'a Subscription,
        payload: &'a Payload,
        vapid: &'a Vapid,
    ) -> DeliverFuture<'a> {
        Box::pin(async move {
            let message = match build_message(sub, payload, vapid) {
                Ok(m) => m,
                Err(e) => return Delivery::Failed(e.to_string()),
            };
            match tokio::time::timeout(SEND_TIMEOUT, self.0.send(message)).await {
                Ok(Ok(())) => Delivery::Sent,
                Ok(Err(WebPushError::EndpointNotValid(_) | WebPushError::EndpointNotFound(_))) => {
                    Delivery::Gone
                }
                Ok(Err(e)) => Delivery::Failed(e.to_string()),
                Err(_) => Delivery::Failed("the push service did not answer".into()),
            }
        })
    }
}

/// What the daemon keeps for pushing: the key pair once read, the inbox items already
/// seen (so only new ones push), and the sender.
pub struct PushState {
    vapid: Mutex<Option<Vapid>>,
    /// `None` until primed: the first look at the inbox pushes nothing.
    pub(crate) seen: Mutex<Option<HashSet<String>>>,
    deliver: Mutex<Arc<dyn Deliver>>,
    pub(crate) started: AtomicBool,
    /// When each device last asked for a test push.
    pub(crate) last_test: Mutex<std::collections::HashMap<String, std::time::Instant>>,
}

impl Default for PushState {
    fn default() -> Self {
        Self {
            vapid: Mutex::new(None),
            seen: Mutex::new(None),
            deliver: Mutex::new(Arc::new(Real(HyperWebPushClient::new()))),
            started: AtomicBool::new(false),
            last_test: Mutex::default(),
        }
    }
}

impl PushState {
    pub(crate) fn deliverer(&self) -> Arc<dyn Deliver> {
        self.deliver
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    #[cfg(test)]
    pub(crate) fn set_deliverer(&self, d: Arc<dyn Deliver>) {
        *self.deliver.lock().unwrap_or_else(PoisonError::into_inner) = d;
    }
}

/// The key pair: read from the secrets store, or made and saved there on first use.
pub fn vapid(app: &AppState) -> Result<Vapid, String> {
    let mut slot = app
        .push
        .vapid
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if let Some(v) = slot.as_ref() {
        return Ok(v.clone());
    }
    let v = keys::load_or_create(&app.secrets)?;
    *slot = Some(v.clone());
    Ok(v)
}

pub use send::spawn;

#[cfg(test)]
mod tests {
    use super::*;
    use ct_codecs::{Base64UrlSafeNoPadding, Encoder};

    #[test]
    fn a_message_for_a_subscription_is_built_encrypted_and_signed() {
        let phone =
            keys::load_or_create(&crate::secrets::Secrets::Memory(Default::default())).unwrap();
        let server =
            keys::load_or_create(&crate::secrets::Secrets::Memory(Default::default())).unwrap();
        let sub = Subscription {
            device_id: "d".into(),
            lang: "en".into(),
            endpoint: "https://fcm.googleapis.com/send/abc".into(),
            p256dh: phone.public.clone(),
            auth: Base64UrlSafeNoPadding::encode_to_string([7u8; 16]).unwrap(),
            kinds: Default::default(),
            quiet_from: None,
            quiet_to: None,
        };
        let payload = Payload {
            title: "T-1 needs a permission".into(),
            tag: "t".into(),
            url: "/m/#/inbox/x".into(),
            badge: 2,
        };
        let m = build_message(&sub, &payload, &server).unwrap();
        assert_eq!(m.endpoint.to_string(), sub.endpoint);
        let p = m.payload.unwrap();
        assert!(!p.content.windows(5).any(|w| w == b"T-1 n"), "not in clear");
        assert!(
            p.crypto_headers
                .iter()
                .any(|(k, _)| k.eq_ignore_ascii_case("authorization"))
        );
    }

    mod routes {
        use axum::Router;
        use axum::body::Body;
        use axum::http::{Request, StatusCode};
        use http_body_util::BodyExt;
        use serde_json::{Value, json};
        use tower::ServiceExt;

        use super::super::send::tests::Fake;
        use super::super::{Deliver, Delivery};
        use crate::api::router;
        use crate::auth::caller::MobileConfig;
        use crate::state::AppState;

        const TAILNET: &str = "mac.tail1.ts.net";

        async fn setup() -> (AppState, Router, String) {
            let config = crate::config::Config {
                home: std::env::temp_dir().join(format!("delilah-push-{}", uuid::Uuid::new_v4())),
                ..crate::config::Config::test_defaults()
            };
            let state = AppState::new(crate::store::Store::in_memory().await.unwrap(), config);
            state.set_mobile_config(MobileConfig {
                enabled: true,
                tailnet_host: Some(TAILNET.into()),
            });
            let (_, token) = state.devices.create("phone", "es").await.unwrap();
            let app = router(state.clone());
            (state, app, token)
        }

        async fn call(
            app: &Router,
            token: Option<&str>,
            method: &str,
            uri: &str,
            body: Option<Value>,
        ) -> (StatusCode, Value) {
            let mut req = Request::builder().method(method).uri(uri);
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

        fn sub() -> Value {
            json!({
                "endpoint": "https://web.push.apple.com/abc",
                "keys": {"p256dh": "BKey", "auth": "auth"},
                "kinds": {"done": false},
                "quiet_from": "22:00",
                "quiet_to": "07:00"
            })
        }

        #[tokio::test]
        async fn vapid_is_readable_by_a_device_and_stable() {
            let (_, app, token) = setup().await;
            let (s, a) = call(&app, Some(&token), "GET", "/api/v1/push/vapid", None).await;
            assert_eq!(s, StatusCode::OK);
            let key = a["public_key"].as_str().unwrap();
            assert!(key.len() > 80);
            let (_, b) = call(&app, Some(&token), "GET", "/api/v1/push/vapid", None).await;
            assert_eq!(b["public_key"], key);
        }

        #[tokio::test]
        async fn a_device_puts_and_deletes_its_subscription() {
            let (state, app, token) = setup().await;
            let (s, _) = call(
                &app,
                Some(&token),
                "PUT",
                "/api/v1/push/subscription",
                Some(sub()),
            )
            .await;
            assert_eq!(s, StatusCode::NO_CONTENT);
            let rows = state.push_subscriptions().active().await.unwrap();
            assert_eq!(rows.len(), 1);
            assert!(!rows[0].kinds.done && rows[0].kinds.failed);

            let bad = json!({"endpoint": "http://fcm.googleapis.com/a", "keys": {"p256dh": "a", "auth": "b"}});
            let (s, _) = call(
                &app,
                Some(&token),
                "PUT",
                "/api/v1/push/subscription",
                Some(bad),
            )
            .await;
            assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);

            let (s, _) = call(
                &app,
                Some(&token),
                "DELETE",
                "/api/v1/push/subscription",
                None,
            )
            .await;
            assert_eq!(s, StatusCode::NO_CONTENT);
            assert!(
                state
                    .push_subscriptions()
                    .active()
                    .await
                    .unwrap()
                    .is_empty()
            );
        }

        #[tokio::test]
        async fn a_local_caller_has_no_subscription_to_set() {
            let (_, app, _) = setup().await;
            let (s, _) = call(&app, None, "PUT", "/api/v1/push/subscription", Some(sub())).await;
            assert_eq!(s, StatusCode::NOT_FOUND);
            let (s, _) = call(&app, None, "POST", "/api/v1/push/test", None).await;
            assert_eq!(s, StatusCode::NOT_FOUND);
        }

        #[tokio::test]
        async fn the_test_push_is_409_without_a_subscription_and_204_with_one() {
            let (state, app, token) = setup().await;
            let fake = Fake::new(Delivery::Sent);
            state
                .push
                .set_deliverer(fake.clone() as std::sync::Arc<dyn Deliver>);
            let (s, _) = call(&app, Some(&token), "POST", "/api/v1/push/test", None).await;
            assert_eq!(s, StatusCode::CONFLICT);
            assert!(fake.sent.lock().unwrap().is_empty());

            let _ = call(
                &app,
                Some(&token),
                "PUT",
                "/api/v1/push/subscription",
                Some(sub()),
            )
            .await;
            let (s, _) = call(&app, Some(&token), "POST", "/api/v1/push/test", None).await;
            assert_eq!(s, StatusCode::NO_CONTENT);
            let sent = fake.sent.lock().unwrap().clone();
            assert_eq!(sent.len(), 1);
            assert_eq!(sent[0].1.tag, "test");
            assert_eq!(sent[0].1.title, "Delilah: las notificaciones funcionan");
        }

        #[tokio::test]
        async fn a_test_push_to_a_dead_subscription_deletes_it() {
            let (state, app, token) = setup().await;
            state
                .push
                .set_deliverer(Fake::new(Delivery::Gone) as std::sync::Arc<dyn Deliver>);
            let _ = call(
                &app,
                Some(&token),
                "PUT",
                "/api/v1/push/subscription",
                Some(sub()),
            )
            .await;
            let (s, _) = call(&app, Some(&token), "POST", "/api/v1/push/test", None).await;
            assert_eq!(s, StatusCode::CONFLICT);
            assert!(
                state
                    .push_subscriptions()
                    .active()
                    .await
                    .unwrap()
                    .is_empty()
            );
        }
    }
}
