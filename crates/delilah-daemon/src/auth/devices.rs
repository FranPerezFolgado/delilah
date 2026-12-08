//! Paired devices: token issue, lookup, sliding expiry, revoke. Only the SHA-256 of a token
//! is stored; the token itself is returned once, at creation.

use std::collections::HashMap;
use std::sync::Mutex;

use chrono::{DateTime, Duration, Utc};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;

pub const TOKEN_PREFIX: &str = "dlh_";
const VALID_DAYS: i64 = 30;
const TOUCH_EVERY_SECS: i64 = 60;

#[derive(Debug, Clone, PartialEq, Eq, sqlx::FromRow)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub lang: String,
    pub created_at: String,
    pub last_seen_at: Option<String>,
    pub expires_at: String,
    pub revoked_at: Option<String>,
    pub digest_seen_at: Option<String>,
}

const COLS: &str =
    "id, name, lang, created_at, last_seen_at, expires_at, revoked_at, digest_seen_at";

pub fn hash_token(token: &str) -> String {
    Sha256::digest(token.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn new_token() -> String {
    let bytes: [u8; 32] = rand::random();
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    format!("{TOKEN_PREFIX}{hex}")
}

pub struct DeviceStore {
    pool: SqlitePool,
    /// Last time each device's `last_seen_at` was written, to throttle writes.
    touched: Mutex<HashMap<String, DateTime<Utc>>>,
}

impl DeviceStore {
    pub fn new(pool: SqlitePool) -> Self {
        Self {
            pool,
            touched: Mutex::new(HashMap::new()),
        }
    }

    /// Creates a device and returns it with its plaintext token (shown only this once).
    pub async fn create(&self, name: &str, lang: &str) -> sqlx::Result<(Device, String)> {
        self.create_at(name, lang, Utc::now()).await
    }

    pub async fn create_at(
        &self,
        name: &str,
        lang: &str,
        now: DateTime<Utc>,
    ) -> sqlx::Result<(Device, String)> {
        let token = new_token();
        let id = uuid::Uuid::new_v4().to_string();
        let created = now.to_rfc3339();
        let expires = (now + Duration::days(VALID_DAYS)).to_rfc3339();
        sqlx::query(
            "INSERT INTO devices (id, name, token_hash, lang, created_at, expires_at) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&id)
        .bind(name)
        .bind(hash_token(&token))
        .bind(lang)
        .bind(&created)
        .bind(&expires)
        .execute(&self.pool)
        .await?;
        let device = self.get(&id).await?.expect("just inserted");
        Ok((device, token))
    }

    pub async fn get(&self, id: &str) -> sqlx::Result<Option<Device>> {
        sqlx::query_as(&format!("SELECT {COLS} FROM devices WHERE id = ?"))
            .bind(id)
            .fetch_optional(&self.pool)
            .await
    }

    /// The device for a token, if the token is valid (not revoked, not expired).
    pub async fn find_by_token(&self, token: &str) -> sqlx::Result<Option<Device>> {
        self.find_by_token_at(token, Utc::now()).await
    }

    pub async fn find_by_token_at(
        &self,
        token: &str,
        now: DateTime<Utc>,
    ) -> sqlx::Result<Option<Device>> {
        let found: Option<Device> =
            sqlx::query_as(&format!("SELECT {COLS} FROM devices WHERE token_hash = ?"))
                .bind(hash_token(token))
                .fetch_optional(&self.pool)
                .await?;
        Ok(found.filter(|d| {
            d.revoked_at.is_none()
                && DateTime::parse_from_rfc3339(&d.expires_at)
                    .map(|e| e.with_timezone(&Utc) > now)
                    .unwrap_or(false)
        }))
    }

    /// Records a use: writes `last_seen_at` and slides `expires_at`, at most once a minute
    /// per device. Returns whether it wrote.
    pub async fn touch(&self, id: &str) -> sqlx::Result<bool> {
        self.touch_at(id, Utc::now()).await
    }

    pub async fn touch_at(&self, id: &str, now: DateTime<Utc>) -> sqlx::Result<bool> {
        {
            let map = self.touched.lock().unwrap();
            if let Some(last) = map.get(id)
                && now.signed_duration_since(*last) < Duration::seconds(TOUCH_EVERY_SECS)
            {
                return Ok(false);
            }
        }
        let r = sqlx::query(
            "UPDATE devices SET last_seen_at = ?, expires_at = ? \
             WHERE id = ? AND revoked_at IS NULL",
        )
        .bind(now.to_rfc3339())
        .bind((now + Duration::days(VALID_DAYS)).to_rfc3339())
        .bind(id)
        .execute(&self.pool)
        .await?;
        if r.rows_affected() > 0 {
            self.touched.lock().unwrap().insert(id.to_string(), now);
        }
        Ok(r.rows_affected() > 0)
    }

    /// Soft delete. Returns whether a live device was revoked.
    pub async fn revoke(&self, id: &str) -> sqlx::Result<bool> {
        self.touched.lock().unwrap().remove(id);
        let r =
            sqlx::query("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
                .bind(Utc::now().to_rfc3339())
                .bind(id)
                .execute(&self.pool)
                .await?;
        Ok(r.rows_affected() > 0)
    }

    /// Non-revoked devices, oldest first.
    pub async fn list(&self) -> sqlx::Result<Vec<Device>> {
        sqlx::query_as(&format!(
            "SELECT {COLS} FROM devices WHERE revoked_at IS NULL ORDER BY created_at, id"
        ))
        .fetch_all(&self.pool)
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use std::str::FromStr;

    async fn pool() -> SqlitePool {
        let options = SqliteConnectOptions::from_str("sqlite::memory:")
            .unwrap()
            .foreign_keys(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn migration_creates_devices_columns() {
        let pool = pool().await;
        let cols: Vec<String> = sqlx::query_scalar("SELECT name FROM pragma_table_info('devices')")
            .fetch_all(&pool)
            .await
            .unwrap();
        for c in [
            "id",
            "name",
            "token_hash",
            "lang",
            "created_at",
            "last_seen_at",
            "expires_at",
            "revoked_at",
            "digest_seen_at",
        ] {
            assert!(cols.contains(&c.to_string()), "missing column {c}");
        }
    }

    #[tokio::test]
    async fn create_returns_token_once_and_stores_only_hash() {
        let pool = pool().await;
        let store = DeviceStore::new(pool.clone());
        let (d, token) = store.create("Phone", "es").await.unwrap();
        assert!(token.starts_with("dlh_"));
        let hash: String = sqlx::query_scalar("SELECT token_hash FROM devices WHERE id = ?")
            .bind(&d.id)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(hash, hash_token(&token));
        assert_eq!(hash.len(), 64);
        assert_ne!(hash, token);
        let (_, other) = store.create("Tablet", "en").await.unwrap();
        assert_ne!(token, other);
    }

    #[tokio::test]
    async fn find_by_token_valid_unknown_expired_revoked() {
        let store = DeviceStore::new(pool().await);
        let now = Utc::now();
        let (d, token) = store.create_at("Phone", "es", now).await.unwrap();
        assert_eq!(
            store
                .find_by_token_at(&token, now)
                .await
                .unwrap()
                .unwrap()
                .id,
            d.id
        );
        assert!(
            store
                .find_by_token_at("dlh_nope", now)
                .await
                .unwrap()
                .is_none()
        );
        let later = now + Duration::days(31);
        assert!(
            store
                .find_by_token_at(&token, later)
                .await
                .unwrap()
                .is_none()
        );
        assert!(store.revoke(&d.id).await.unwrap());
        assert!(store.find_by_token_at(&token, now).await.unwrap().is_none());
        assert!(!store.revoke(&d.id).await.unwrap());
    }

    #[tokio::test]
    async fn use_slides_expiry() {
        let store = DeviceStore::new(pool().await);
        let now = Utc::now();
        let (d, token) = store.create_at("Phone", "es", now).await.unwrap();
        let day20 = now + Duration::days(20);
        assert!(store.touch_at(&d.id, day20).await.unwrap());
        // 31 days after creation, but only 11 after last use.
        let day31 = now + Duration::days(31);
        assert!(
            store
                .find_by_token_at(&token, day31)
                .await
                .unwrap()
                .is_some()
        );
        let day51 = now + Duration::days(51);
        assert!(
            store
                .find_by_token_at(&token, day51)
                .await
                .unwrap()
                .is_none()
        );
    }

    #[tokio::test]
    async fn touch_writes_at_most_once_a_minute() {
        let store = DeviceStore::new(pool().await);
        let now = Utc::now();
        let (d, _) = store.create_at("Phone", "es", now).await.unwrap();
        assert!(store.touch_at(&d.id, now).await.unwrap());
        assert!(
            !store
                .touch_at(&d.id, now + Duration::seconds(30))
                .await
                .unwrap()
        );
        let seen = store
            .get(&d.id)
            .await
            .unwrap()
            .unwrap()
            .last_seen_at
            .unwrap();
        assert_eq!(seen, now.to_rfc3339());
        assert!(
            store
                .touch_at(&d.id, now + Duration::seconds(61))
                .await
                .unwrap()
        );
    }

    #[tokio::test]
    async fn touch_does_not_extend_a_revoked_device() {
        let store = DeviceStore::new(pool().await);
        let now = Utc::now();
        let (d, _) = store.create_at("Phone", "es", now).await.unwrap();
        let before = store.get(&d.id).await.unwrap().unwrap().expires_at;
        store.revoke(&d.id).await.unwrap();
        assert!(
            !store
                .touch_at(&d.id, now + Duration::days(5))
                .await
                .unwrap()
        );
        let after = store.get(&d.id).await.unwrap().unwrap();
        assert_eq!(after.expires_at, before);
        assert!(after.last_seen_at.is_none());
    }

    #[tokio::test]
    async fn list_hides_revoked() {
        let store = DeviceStore::new(pool().await);
        let (a, _) = store.create("A", "es").await.unwrap();
        let (b, _) = store.create("B", "es").await.unwrap();
        store.revoke(&a.id).await.unwrap();
        let list = store.list().await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, b.id);
        // Revoked rows stay for history.
        assert!(
            store
                .get(&a.id)
                .await
                .unwrap()
                .unwrap()
                .revoked_at
                .is_some()
        );
    }
}
