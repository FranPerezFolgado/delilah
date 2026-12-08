//! The sender: when the inbox gets something new that waits on the user, push it to the
//! paired phones whose settings allow it. The payload names the task and where to go, never
//! what the agent said (FR-030). `POST /api/v1/push/test` sends one on demand (FR-031).

use std::collections::HashSet;
use std::sync::PoisonError;
use std::sync::atomic::Ordering;

use axum::extract::State;
use axum::http::StatusCode;
use chrono::{Local, NaiveTime};

use super::subscriptions::Subscription;
use super::{Delivery, Payload};
use crate::api::ApiError;
use crate::auth::caller::DeviceCaller;
use crate::events::Topic;
use crate::inbox::{InboxItem, ItemKind};
use crate::state::AppState;

/// The kinds of event a phone can switch on and off.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PushKind {
    Permission,
    Question,
    Plan,
    Done,
    Failed,
}

/// What an inbox item pushes as, if it pushes at all.
pub fn push_kind(item: &InboxItem) -> Option<PushKind> {
    Some(match item.kind {
        ItemKind::Permission => PushKind::Permission,
        // A question that carries a proposal is a plan to approve.
        ItemKind::Question if item.ask.as_ref().is_some_and(|a| a.proposal.is_some()) => {
            PushKind::Plan
        }
        ItemKind::Question => PushKind::Question,
        ItemKind::Error | ItemKind::Failed | ItemKind::PrFailed => PushKind::Failed,
        ItemKind::Review | ItemKind::SuggestReview => PushKind::Done,
        _ => return None,
    })
}

fn allows(sub: &Subscription, kind: PushKind) -> bool {
    match kind {
        PushKind::Permission => sub.kinds.permission,
        PushKind::Question => sub.kinds.question,
        PushKind::Plan => sub.kinds.plan,
        PushKind::Done => sub.kinds.done,
        PushKind::Failed => sub.kinds.failed,
    }
}

/// Whether `now` falls in the quiet hours; they may wrap midnight. No pair, or the same
/// time twice, is no quiet hours.
pub fn in_quiet_hours(from: Option<NaiveTime>, to: Option<NaiveTime>, now: NaiveTime) -> bool {
    match (from, to) {
        (Some(a), Some(b)) if a < b => a <= now && now < b,
        (Some(a), Some(b)) if a > b => now >= a || now < b,
        _ => false,
    }
}

/// The notification title, in the device's language. The task key identifies; nothing
/// the agent wrote goes in.
pub fn title(lang: &str, kind: PushKind, task: &str) -> String {
    let es = lang != "en";
    let pick = |es_text: &str, en_text: &str| if es { es_text } else { en_text }.to_string();
    match kind {
        PushKind::Permission => pick(
            &format!("{task} necesita un permiso"),
            &format!("{task} needs a permission"),
        ),
        PushKind::Question => pick(
            &format!("{task} tiene una pregunta"),
            &format!("{task} has a question"),
        ),
        PushKind::Plan => pick(
            &format!("{task} tiene un plan por aprobar"),
            &format!("{task} has a plan to approve"),
        ),
        PushKind::Done => pick(
            &format!("{task} está lista para revisar"),
            &format!("{task} is ready to review"),
        ),
        PushKind::Failed => pick(&format!("{task} falló"), &format!("{task} failed")),
    }
}

/// Where tapping the notification goes.
fn url_of(item: &InboxItem) -> String {
    format!("/m/#/inbox/{}", item.id)
}

/// How many of the items wait on the user: the badge.
fn waiting(items: &[InboxItem]) -> u32 {
    items.iter().filter(|i| i.kind.is_blocking()).count() as u32
}

/// Most devices pushed to at the same time.
const MAX_PARALLEL: usize = 8;
/// Least time between two test pushes of one device.
const TEST_EVERY: std::time::Duration = std::time::Duration::from_secs(10);

/// Pushes one payload; a dead subscription is deleted. Whether it was sent.
async fn deliver(app: &AppState, sub: &Subscription, payload: &Payload) -> Delivery {
    let vapid = match super::vapid(app) {
        Ok(v) => v,
        Err(e) => return Delivery::Failed(e),
    };
    let outcome = app.push.deliverer().deliver(sub, payload, &vapid).await;
    match &outcome {
        Delivery::Sent => {}
        Delivery::Gone => {
            tracing::info!(device = %sub.device_id, "push subscription is gone: removed");
            if let Err(e) = app.push_subscriptions().delete(&sub.device_id).await {
                tracing::warn!("cannot remove a dead push subscription: {e}");
            }
        }
        Delivery::Failed(e) => tracing::warn!(device = %sub.device_id, "push failed: {e}"),
    }
    outcome
}

/// Pushes the new items to every subscription that wants them. `now` is local time.
pub async fn notify_new(
    app: &AppState,
    new: &[&InboxItem],
    badge: u32,
    subs: &[Subscription],
    now: NaiveTime,
) {
    for item in new {
        let Some(kind) = push_kind(item) else {
            continue;
        };
        // Devices in parallel, in bounded batches: one slow endpoint must not hold the rest.
        let wanted: Vec<&Subscription> = subs
            .iter()
            .filter(|s| allows(s, kind) && !in_quiet_hours(s.quiet_from, s.quiet_to, now))
            .collect();
        for batch in wanted.chunks(MAX_PARALLEL) {
            let mut set = tokio::task::JoinSet::new();
            for sub in batch {
                let payload = Payload {
                    title: title(&sub.lang, kind, &item.task),
                    tag: item.id.clone(),
                    url: url_of(item),
                    badge,
                };
                let (app, sub) = (app.clone(), (*sub).clone());
                set.spawn(async move { deliver(&app, &sub, &payload).await });
            }
            while set.join_next().await.is_some() {}
        }
    }
}

/// Looks at the inbox and pushes what is new since the last look. The first look only
/// remembers what is there.
pub async fn scan(app: &AppState, now: NaiveTime) {
    let subs = match app.push_subscriptions().active().await {
        Ok(s) if !s.is_empty() => s,
        Ok(_) => {
            // Nobody to tell: forget, so the next subscriber starts from what is there then.
            *app.push.seen.lock().unwrap_or_else(PoisonError::into_inner) = None;
            return;
        }
        Err(e) => {
            tracing::warn!("cannot read the push subscriptions: {e}");
            return;
        }
    };
    let items = match crate::inbox::pending(app).await {
        Ok(i) => i,
        Err(_) => return,
    };
    let ids: HashSet<String> = items.iter().map(|i| i.id.clone()).collect();
    let previous = app
        .push
        .seen
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .replace(ids);
    let Some(previous) = previous else {
        return;
    };
    let new: Vec<&InboxItem> = items.iter().filter(|i| !previous.contains(&i.id)).collect();
    if !new.is_empty() {
        notify_new(app, &new, waiting(&items), &subs, now).await;
    }
}

/// Remembers what the inbox holds now without pushing it.
pub async fn prime(app: &AppState) {
    if let Ok(items) = crate::inbox::pending(app).await {
        *app.push.seen.lock().unwrap_or_else(PoisonError::into_inner) =
            Some(items.into_iter().map(|i| i.id).collect());
    }
}

/// Starts the sender: it follows the change feed and scans on each inbox change. Once per
/// state; does nothing outside a runtime or in unit tests (which call `scan` themselves).
pub fn spawn(app: AppState) {
    if cfg!(test) {
        return;
    }
    let Ok(runtime) = tokio::runtime::Handle::try_current() else {
        return;
    };
    if app.push.started.swap(true, Ordering::SeqCst) {
        return;
    }
    let mut rx = app.events.subscribe();
    runtime.spawn(async move {
        loop {
            match rx.recv().await {
                Ok(Topic::Inbox | Topic::Resync)
                | Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                    scan(&app, Local::now().time()).await;
                }
                Ok(_) => {}
                Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
            }
        }
    });
}

/// `POST /api/v1/push/test`: device only. Sends the device a test notification, whatever
/// its toggles and quiet hours say. 409 if it has no subscription (or it just died).
pub async fn test(
    device: DeviceCaller,
    State(app): State<AppState>,
) -> Result<StatusCode, ApiError> {
    let sub = app
        .push_subscriptions()
        .get(&device.id)
        .await
        .map_err(|e| ApiError::internal(format!("push subscriptions: {e}")))?
        .ok_or_else(|| ApiError::conflict("this device has no push subscription"))?;
    {
        let mut last = app
            .push
            .last_test
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let now = std::time::Instant::now();
        if last
            .get(&device.id)
            .is_some_and(|t| now.duration_since(*t) < TEST_EVERY)
        {
            return Err(ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "wait a few seconds before testing again",
            ));
        }
        last.retain(|_, t| now.duration_since(*t) < TEST_EVERY);
        last.insert(device.id.clone(), now);
    }
    let es = sub.lang != "en";
    let payload = Payload {
        title: if es {
            "Delilah: las notificaciones funcionan"
        } else {
            "Delilah: notifications work"
        }
        .into(),
        tag: "test".into(),
        url: "/m/#/inbox".into(),
        badge: crate::inbox::pending(&app)
            .await
            .map(|i| waiting(&i))
            .unwrap_or(0),
    };
    match deliver(&app, &sub, &payload).await {
        Delivery::Sent => Ok(StatusCode::NO_CONTENT),
        Delivery::Gone => Err(ApiError::conflict("the push subscription expired")),
        // The detail was logged by `deliver`; the push service's text stays server side.
        Delivery::Failed(_) => Err(ApiError::new(
            StatusCode::BAD_GATEWAY,
            "the push service refused it",
        )),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use std::sync::{Arc, Mutex};

    use super::*;
    use crate::push::keys::Vapid;
    use crate::push::subscriptions::tests::body;
    use crate::push::{Deliver, DeliverFuture};
    use delilah_core::{Event, Task, TaskKey};

    /// Records what would be pushed; answers with `outcome`.
    pub(crate) struct Fake {
        pub sent: Mutex<Vec<(String, Payload)>>,
        pub outcome: Mutex<Delivery>,
    }

    impl Fake {
        pub(crate) fn new(outcome: Delivery) -> Arc<Self> {
            Arc::new(Self {
                sent: Mutex::default(),
                outcome: Mutex::new(outcome),
            })
        }
    }

    impl Deliver for Fake {
        fn deliver<'a>(
            &'a self,
            sub: &'a Subscription,
            payload: &'a Payload,
            _: &'a Vapid,
        ) -> DeliverFuture<'a> {
            Box::pin(async move {
                self.sent
                    .lock()
                    .unwrap()
                    .push((sub.endpoint.clone(), payload.clone()));
                self.outcome.lock().unwrap().clone()
            })
        }
    }

    /// Slow for the endpoints that contain `slow`; counts how many run at once.
    struct Slow {
        running: std::sync::atomic::AtomicUsize,
        peak: std::sync::atomic::AtomicUsize,
    }

    impl Deliver for Slow {
        fn deliver<'a>(
            &'a self,
            sub: &'a Subscription,
            _: &'a Payload,
            _: &'a Vapid,
        ) -> DeliverFuture<'a> {
            Box::pin(async move {
                let n = self.running.fetch_add(1, Ordering::SeqCst) + 1;
                self.peak.fetch_max(n, Ordering::SeqCst);
                let ms = if sub.endpoint.contains("slow") {
                    300
                } else {
                    10
                };
                tokio::time::sleep(std::time::Duration::from_millis(ms)).await;
                self.running.fetch_sub(1, Ordering::SeqCst);
                Delivery::Sent
            })
        }
    }

    fn t(h: u32, m: u32) -> NaiveTime {
        NaiveTime::from_hms_opt(h, m, 0).unwrap()
    }

    async fn app_with_phone() -> (AppState, String, Arc<Fake>) {
        let store = crate::store::Store::in_memory().await.unwrap();
        let app = AppState::new(store, crate::config::Config::test_defaults());
        let (d, _) = app.devices.create("phone", "en").await.unwrap();
        let fake = Fake::new(Delivery::Sent);
        app.push.set_deliverer(fake.clone());
        (app, d.id, fake)
    }

    async fn fail_task(app: &AppState, key: &str) {
        let k = TaskKey::new(key);
        app.store
            .create_task(&Task::new(k.clone(), "t", "project"))
            .await
            .unwrap();
        for ev in [
            Event::Start,
            Event::WorkspaceReady,
            Event::Fail {
                reason: "boom secret detail".into(),
            },
        ] {
            app.store
                .apply_event(&k, ev, chrono::Utc::now())
                .await
                .unwrap();
        }
    }

    #[test]
    fn quiet_hours_wrap_midnight_and_an_empty_pair_is_none() {
        let (a, b) = (Some(t(22, 0)), Some(t(7, 0)));
        assert!(in_quiet_hours(a, b, t(23, 30)));
        assert!(in_quiet_hours(a, b, t(6, 59)));
        assert!(!in_quiet_hours(a, b, t(7, 0)));
        assert!(!in_quiet_hours(a, b, t(12, 0)));
        assert!(in_quiet_hours(Some(t(13, 0)), Some(t(14, 0)), t(13, 0)));
        assert!(!in_quiet_hours(Some(t(13, 0)), Some(t(14, 0)), t(14, 0)));
        assert!(!in_quiet_hours(None, None, t(3, 0)));
        assert!(!in_quiet_hours(a, a, t(22, 0)));
    }

    #[test]
    fn titles_follow_the_device_language_and_carry_only_the_key() {
        assert_eq!(
            title("es", PushKind::Permission, "T-1"),
            "T-1 necesita un permiso"
        );
        assert_eq!(title("en", PushKind::Failed, "T-1"), "T-1 failed");
        assert_eq!(
            title("xx", PushKind::Done, "T-1"),
            "T-1 está lista para revisar"
        );
    }

    #[tokio::test]
    async fn only_the_five_kinds_push_and_a_plan_is_a_question_with_a_proposal() {
        let item = |k| InboxItem::new(k, "T-1".into(), "t".into());
        assert_eq!(
            push_kind(&item(ItemKind::Permission)),
            Some(PushKind::Permission)
        );
        assert_eq!(
            push_kind(&item(ItemKind::Question)),
            Some(PushKind::Question)
        );
        assert_eq!(push_kind(&item(ItemKind::Error)), Some(PushKind::Failed));
        assert_eq!(push_kind(&item(ItemKind::Failed)), Some(PushKind::Failed));
        assert_eq!(push_kind(&item(ItemKind::Review)), Some(PushKind::Done));
        assert_eq!(push_kind(&item(ItemKind::TurnDone)), None);
        assert_eq!(push_kind(&item(ItemKind::PrOpened)), None);
        assert_eq!(push_kind(&item(ItemKind::Paused)), None);
    }

    #[tokio::test]
    async fn a_new_item_pushes_once_with_no_content_and_the_badge() {
        let (app, id, fake) = app_with_phone().await;
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        prime(&app).await;
        fail_task(&app, "T-1").await;
        scan(&app, t(12, 0)).await;
        scan(&app, t(12, 0)).await;
        let sent = fake.sent.lock().unwrap().clone();
        assert_eq!(sent.len(), 1, "once, not on every look");
        let (endpoint, p) = &sent[0];
        assert_eq!(endpoint, "https://fcm.googleapis.com/a");
        assert_eq!(p.title, "T-1 failed");
        assert!(p.url.starts_with("/m/#/inbox/failed:T-1:"));
        assert_eq!(p.tag, p.url.trim_start_matches("/m/#/inbox/"));
        let json = serde_json::to_string(p).unwrap();
        assert!(!json.contains("boom") && !json.contains("secret"), "{json}");
        assert_eq!(p.badge, 0, "a failed task is not an ask that waits");
    }

    #[tokio::test]
    async fn what_was_there_before_the_subscription_does_not_push() {
        let (app, id, fake) = app_with_phone().await;
        fail_task(&app, "T-1").await;
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        prime(&app).await;
        scan(&app, t(12, 0)).await;
        assert!(fake.sent.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn toggles_and_quiet_hours_hold_a_push_back() {
        let (app, id, fake) = app_with_phone().await;
        let mut b = body("https://fcm.googleapis.com/a");
        b.kinds.failed = false;
        app.push_subscriptions().put(&id, &b).await.unwrap();
        prime(&app).await;
        fail_task(&app, "T-1").await;
        scan(&app, t(12, 0)).await;
        assert!(fake.sent.lock().unwrap().is_empty(), "failed is off");

        let mut b = body("https://fcm.googleapis.com/a");
        b.quiet_from = Some("22:00".into());
        b.quiet_to = Some("07:00".into());
        app.push_subscriptions().put(&id, &b).await.unwrap();
        fail_task(&app, "T-2").await;
        scan(&app, t(23, 0)).await;
        assert!(fake.sent.lock().unwrap().is_empty(), "quiet hours");

        fail_task(&app, "T-3").await;
        scan(&app, t(12, 0)).await;
        assert_eq!(fake.sent.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_revoked_device_gets_nothing_and_a_dead_subscription_is_deleted() {
        let (app, id, fake) = app_with_phone().await;
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        prime(&app).await;
        *fake.outcome.lock().unwrap() = Delivery::Gone;
        fail_task(&app, "T-1").await;
        scan(&app, t(12, 0)).await;
        assert_eq!(fake.sent.lock().unwrap().len(), 1);
        assert!(
            app.push_subscriptions().get(&id).await.unwrap().is_none(),
            "404/410 deletes the row"
        );

        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        app.devices.revoke(&id).await.unwrap();
        fail_task(&app, "T-2").await;
        scan(&app, t(12, 0)).await;
        assert_eq!(fake.sent.lock().unwrap().len(), 1, "revoked: no new push");
    }

    #[tokio::test]
    async fn a_failed_push_keeps_the_subscription() {
        let (app, id, fake) = app_with_phone().await;
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        prime(&app).await;
        *fake.outcome.lock().unwrap() = Delivery::Failed("503".into());
        fail_task(&app, "T-1").await;
        scan(&app, t(12, 0)).await;
        assert!(app.push_subscriptions().get(&id).await.unwrap().is_some());
    }

    #[tokio::test]
    async fn devices_are_pushed_in_parallel_so_a_slow_one_does_not_hold_the_rest() {
        let (app, id, _) = app_with_phone().await;
        let slow = Arc::new(Slow {
            running: Default::default(),
            peak: Default::default(),
        });
        app.push.set_deliverer(slow.clone());
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/slow"))
            .await
            .unwrap();
        let mut ids = vec![id];
        for i in 0..3 {
            let (d, _) = app.devices.create(&format!("d{i}"), "en").await.unwrap();
            app.push_subscriptions()
                .put(&d.id, &body("https://fcm.googleapis.com/a"))
                .await
                .unwrap();
            ids.push(d.id);
        }
        fail_task(&app, "T-9").await;
        let subs = app.push_subscriptions().active().await.unwrap();
        let items = crate::inbox::pending(&app).await.unwrap_or_default();
        let new: Vec<&InboxItem> = items.iter().collect();
        let started = std::time::Instant::now();
        notify_new(&app, &new, 1, &subs, t(12, 0)).await;
        assert!(
            slow.peak.load(Ordering::SeqCst) >= 4,
            "all four run together"
        );
        assert!(started.elapsed() < std::time::Duration::from_millis(600));
    }

    #[tokio::test]
    async fn a_second_test_push_within_ten_seconds_is_429() {
        let (app, id, fake) = app_with_phone().await;
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        let dev = || DeviceCaller {
            id: id.clone(),
            name: "phone".into(),
        };
        assert!(matches!(
            test(dev(), State(app.clone())).await,
            Ok(StatusCode::NO_CONTENT)
        ));
        let Err(err) = test(dev(), State(app.clone())).await else {
            panic!("not limited")
        };
        assert_eq!(err.status, StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(fake.sent.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_failed_test_push_does_not_leak_the_push_service_text() {
        let (app, id, _) = app_with_phone().await;
        app.push
            .set_deliverer(Fake::new(Delivery::Failed("secret internal detail".into())));
        app.push_subscriptions()
            .put(&id, &body("https://fcm.googleapis.com/a"))
            .await
            .unwrap();
        let Err(err) = test(
            DeviceCaller {
                id,
                name: "phone".into(),
            },
            State(app),
        )
        .await
        else {
            panic!("sent")
        };
        assert_eq!(err.status, StatusCode::BAD_GATEWAY);
        assert!(!err.message.contains("secret"));
    }
}
