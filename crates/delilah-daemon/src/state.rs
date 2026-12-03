use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use axum::extract::FromRef;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;

use crate::config::Config;
use crate::events::{Events, Topic};
use crate::gh::{CliGh, Gh, GhClient};
use crate::notify::Notifier;
use crate::prs::Backoff;
use crate::secrets::Secrets;
use crate::sessions::Sessions;
use crate::specs::SpecSummary;
use crate::store::Store;

/// The subscription's usage windows, as last reported by any agent's status line:
/// all tasks share one account, so the newest report is the truth.
#[derive(Debug, Clone, Serialize)]
pub struct UsageReport {
    pub at: DateTime<Utc>,
    pub task: String,
    pub rate_limits: Value,
}

/// How task and project agents are launched with respect to permissions (the
/// `agent-permissions` preference): `Auto` is Claude's auto mode, `Default` is Claude's
/// own default (it asks for everything not already allowed).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentPermissions {
    Auto,
    Default,
}

#[derive(Clone)]
pub struct AppState {
    pub store: Store,
    pub config: Arc<Config>,
    pub sessions: Arc<Sessions>,
    pub usage: Arc<Mutex<Option<UsageReport>>>,
    /// Keep-awake for the phone's Más screen (`mac.rs`).
    pub mac: Arc<crate::mac::Mac>,
    pub notifier: Notifier,
    pub secrets: Secrets,
    /// Each task's spec as last read, by task key (see `specs.rs`).
    pub specs: Arc<Mutex<HashMap<String, SpecSummary>>>,
    /// What changed, for clients listening on `/api/v1/events`.
    pub events: Events,
    /// AskUserQuestion questions waiting for an answer from Delilah.
    pub asks: Arc<crate::asks::Asks>,
    /// Permissions a chat-mode agent waits on (see `permissions.rs`).
    pub permissions: Arc<crate::permissions::Permissions>,
    /// The language Delilah speaks in (see `lang.rs`); Spanish until `main` reads
    /// the preference.
    pub lang: crate::lang::Current,
    /// Tasks the inbox suggests moving to review (see `phases.rs`).
    pub review_hints: Arc<Mutex<std::collections::HashSet<String>>>,
    /// Per live session: the transcript size seen and its token meter (see `transcript_watch.rs`).
    pub(crate) transcript_progress:
        Arc<Mutex<HashMap<String, crate::transcript_watch::TranscriptProgress>>>,
    /// The saving-mode handoffs' lock and in-flight starts (see `handoff.rs`).
    pub handoffs: Arc<crate::handoff::HandoffCoordinator>,
    /// One lock per task for the branch and name triggers (see `branching.rs`).
    pub(crate) branching: Arc<crate::branching::BranchLocks>,
    /// The autopilot finishes running now, and their retries (see `autopilot/finish.rs`).
    pub(crate) finishing: Arc<crate::autopilot::Finishing>,
    /// Whether Claude sessions start with Remote Control (the `remote-control`
    /// preference); off until `main` reads it.
    remote_control: Arc<AtomicBool>,
    /// The `agent-permissions` preference, as an `AgentPermissions` (0 = Auto, 1 =
    /// Default); `Auto` until `main` reads it.
    agent_permissions: Arc<AtomicU8>,
    /// The user's `gh`, behind a trait so tests answer with canned output.
    pub gh: Arc<GhClient>,
    /// Per repo (`host/owner/name`): when to try `gh` again after it failed.
    pub(crate) pr_backoff: Arc<Mutex<Backoff>>,
    /// Tasks whose PRs are being checked now: one check per task at a time.
    pub(crate) pr_checking: Arc<Mutex<HashSet<String>>>,
    /// Tasks with a delayed check already waiting, so a burst of pushes makes one.
    pub(crate) pr_nudges: Arc<Mutex<HashSet<String>>>,
    /// Tasks whose CI autofix is being evaluated now: one at a time per task.
    pub(crate) autofix_running: Arc<Mutex<HashSet<String>>>,
    /// Tasks whose turn end is being judged for CI autofix now: one at a time per task.
    pub(crate) autofix_judging: Arc<Mutex<HashSet<String>>>,
    /// The previews the daemon runs, one per task at most (see `preview.rs`).
    pub(crate) previews: Arc<crate::preview::Previews>,
    /// Recent activity events per Claude session (see `activity_log.rs`).
    pub activity_log: Arc<Mutex<crate::activity_log::ActivityLog>>,
    /// Set when the log grew without the `Activity` view changing; the watcher's tick
    /// announces it.
    pub activity_dirty: Arc<AtomicBool>,
    /// Web Push: the VAPID key, what the inbox showed last, the sender (see `push/`).
    pub(crate) push: Arc<crate::push::PushState>,
    /// Face ID passkey ceremonies in flight (see `passkey.rs`).
    pub(crate) passkeys: Arc<crate::passkey::Ceremonies>,
    /// The paired devices (see `auth/devices.rs`).
    pub devices: Arc<crate::auth::devices::DeviceStore>,
    /// The open pairing and the redeem rate limit (see `auth/pairing.rs`).
    pub(crate) pairings: Arc<Mutex<crate::auth::pairing::Pairings>>,
    /// The mobile switch and tailnet name, as the classifier reads them on each request;
    /// off until something sets it (see `set_mobile_config`).
    mobile: Arc<tokio::sync::watch::Sender<crate::auth::caller::MobileConfig>>,
    /// The built mobile app served at `/m` (`DELILAH_MOBILE_DIR`).
    mobile_dir: Arc<std::sync::RwLock<Option<std::path::PathBuf>>>,
}

/// Marks a task's autofix as being evaluated; dropping it lets the next one run.
pub(crate) struct AutofixGuard {
    running: Arc<Mutex<HashSet<String>>>,
    key: String,
}

impl Drop for AutofixGuard {
    fn drop(&mut self) {
        self.running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.key);
    }
}

/// Unit tests must never touch the real Keychain; `DELILAH_SECRETS=memory` also asks for it.
fn use_memory_secrets(secrets_in_memory: bool, under_test: bool) -> bool {
    under_test || secrets_in_memory
}

impl AppState {
    pub fn new(store: Store, config: Config) -> Self {
        let notifier = if config.notify {
            Notifier::MacOs
        } else {
            Notifier::Recorder(Arc::default())
        };
        let secrets_in_memory = config.secrets_in_memory;
        let gh_program = config.gh_program.clone();
        let events = Events::default();
        let devices = Arc::new(crate::auth::devices::DeviceStore::new(store.pool.clone()));
        Self {
            devices,
            push: Arc::default(),
            passkeys: Arc::default(),
            pairings: Arc::default(),
            mobile: Arc::new(tokio::sync::watch::channel(Default::default()).0),
            mobile_dir: Arc::new(std::sync::RwLock::new(crate::config::mobile_dir_from(
                |k| std::env::var_os(k),
            ))),
            store,
            config: Arc::new(config),
            previews: Arc::new(crate::preview::Previews::new(events.clone())),
            sessions: Arc::new(Sessions::new(events.clone())),
            usage: Arc::default(),
            mac: Arc::new(crate::mac::Mac::new(crate::mac::caffeinate_from(|k| {
                std::env::var_os(k)
            }))),
            notifier,
            // Unit tests must never touch the real Keychain.
            secrets: if use_memory_secrets(secrets_in_memory, cfg!(test)) {
                Secrets::Memory(Arc::default())
            } else {
                Secrets::Keychain
            },
            specs: Arc::default(),
            events,
            asks: Arc::default(),
            permissions: Arc::default(),
            // English unless told otherwise (decision 81).
            lang: crate::lang::Current::default(),
            review_hints: Arc::default(),
            transcript_progress: Arc::default(),
            handoffs: Arc::default(),
            branching: Arc::default(),
            finishing: Arc::default(),
            remote_control: Arc::default(),
            agent_permissions: Arc::default(),
            gh: Arc::new(GhClient::new(Arc::new(CliGh {
                program: gh_program,
            }))),
            pr_backoff: Arc::default(),
            pr_checking: Arc::default(),
            pr_nudges: Arc::default(),
            autofix_running: Arc::default(),
            autofix_judging: Arc::default(),
            activity_log: Arc::new(Mutex::new(
                crate::activity_log::ActivityLog::new(Utc::now()),
            )),
            activity_dirty: Arc::default(),
        }
    }

    /// The devices' Web Push subscriptions.
    pub(crate) fn push_subscriptions(&self) -> crate::push::subscriptions::Subscriptions {
        crate::push::subscriptions::Subscriptions::new(self.store.pool.clone())
    }

    /// Where the built mobile app is, if anywhere.
    pub fn mobile_dir(&self) -> Option<std::path::PathBuf> {
        self.mobile_dir
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone()
    }

    pub fn set_mobile_dir(&self, dir: Option<std::path::PathBuf>) {
        *self
            .mobile_dir
            .write()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = dir;
    }

    /// The mobile switch as of now.
    pub fn mobile_config(&self) -> crate::auth::caller::MobileConfig {
        self.mobile.borrow().clone()
    }

    /// Replaces the mobile switch; the next request sees it.
    pub fn set_mobile_config(&self, config: crate::auth::caller::MobileConfig) {
        self.mobile.send_replace(config);
    }

    /// The same state talking to another `gh` (tests inject a fake).
    pub fn with_gh(mut self, gh: Arc<dyn Gh>) -> Self {
        self.gh = Arc::new(GhClient::new(gh));
        self
    }

    /// Takes the task's turn-end judging; `None` when another one is running.
    pub(crate) fn claim_autofix_judging(&self, key: &str) -> Option<AutofixGuard> {
        let fresh = self
            .autofix_judging
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(key.to_string());
        fresh.then(|| AutofixGuard {
            running: self.autofix_judging.clone(),
            key: key.to_string(),
        })
    }

    /// Like [`claim_autofix`](Self::claim_autofix), but waits a little for an evaluation
    /// that is running to end, so what the caller does next (cancel and tear down) comes
    /// after it. `None` when it did not end in time.
    pub(crate) async fn claim_autofix_waiting(&self, key: &str) -> Option<AutofixGuard> {
        for _ in 0..40 {
            if let Some(guard) = self.claim_autofix(key) {
                return Some(guard);
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        self.claim_autofix(key)
    }

    /// Takes the task's autofix evaluation; `None` when another one is running.
    pub(crate) fn claim_autofix(&self, key: &str) -> Option<AutofixGuard> {
        let fresh = self
            .autofix_running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(key.to_string());
        fresh.then(|| AutofixGuard {
            running: self.autofix_running.clone(),
            key: key.to_string(),
        })
    }

    pub fn lang(&self) -> crate::lang::Lang {
        self.lang.get()
    }

    /// Reads the `language` preference again (at start, and when it changes).
    pub async fn load_language(&self) {
        let value: Option<Value> = self.store.setting("pref:language").await.ok().flatten();
        let setting = value.as_ref().and_then(Value::as_str).map(str::to_string);
        let lang =
            tokio::task::spawn_blocking(move || crate::lang::from_setting(setting.as_deref()))
                .await
                .unwrap_or(crate::lang::Lang::En);
        self.lang.set(lang);
    }

    pub fn remote_control(&self) -> bool {
        self.remote_control.load(Ordering::Relaxed)
    }

    /// Reads the `remote-control` preference again (at start, and when it changes).
    pub async fn load_remote_control(&self) {
        let value: Option<Value> = self
            .store
            .setting("pref:remote-control")
            .await
            .ok()
            .flatten();
        let on = value.as_ref().and_then(Value::as_bool).unwrap_or(false);
        self.remote_control.store(on, Ordering::Relaxed);
    }

    pub fn agent_permissions(&self) -> AgentPermissions {
        match self.agent_permissions.load(Ordering::Relaxed) {
            1 => AgentPermissions::Default,
            _ => AgentPermissions::Auto,
        }
    }

    /// Reads the `agent-permissions` preference again (at start, and when it changes):
    /// `"default"` gives `Default`; anything else, including unset, gives `Auto`. A store
    /// that cannot be read leaves the mode as it was, so a failed read never widens it.
    pub async fn load_agent_permissions(&self) {
        let value: Option<Value> = match self.store.setting("pref:agent-permissions").await {
            Ok(value) => value,
            Err(e) => {
                tracing::warn!("cannot read the agent-permissions preference: {e}");
                return;
            }
        };
        let mode = match value.as_ref().and_then(Value::as_str) {
            Some("default") => 1,
            _ => 0,
        };
        self.agent_permissions.store(mode, Ordering::Relaxed);
    }

    pub fn emit(&self, topic: Topic) {
        self.events.emit(topic);
    }

    pub fn latest_limits(&self) -> Option<Value> {
        self.usage
            .lock()
            .unwrap()
            .as_ref()
            .map(|u| u.rate_limits.clone())
    }
}

impl FromRef<AppState> for Store {
    fn from_ref(state: &AppState) -> Self {
        state.store.clone()
    }
}

#[cfg(test)]
mod secrets_tests {
    use super::use_memory_secrets;

    #[test]
    fn memory_secrets_under_test_or_when_asked() {
        assert!(use_memory_secrets(true, false));
        assert!(use_memory_secrets(false, true));
        assert!(!use_memory_secrets(false, false));
    }
}

#[cfg(test)]
mod autofix_guard_tests {
    use super::*;

    async fn app() -> AppState {
        AppState::new(Store::in_memory().await.unwrap(), Config::test_defaults())
    }

    #[tokio::test]
    async fn the_guard_is_per_task_and_released_on_drop() {
        let app = app().await;
        let first = app.claim_autofix("PROJ-1").unwrap();
        assert!(app.claim_autofix("PROJ-1").is_none());
        assert!(app.claim_autofix("PROJ-2").is_some());
        drop(first);
        assert!(app.claim_autofix("PROJ-1").is_some());
    }
}
