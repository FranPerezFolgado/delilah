//! The mobile switch (spec 018): the tailnet name and on/off, kept in the `settings` table
//! and mirrored into the `AppState` snapshot the guard reads on each request, so a change
//! applies at once with no restart. Also serves the built mobile app at `/m`.

use axum::Json;
use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{HeaderValue, Request, StatusCode, Uri, header};
use axum::response::{IntoResponse, Redirect, Response};
use serde::{Deserialize, Serialize};
use tower_http::services::ServeDir;

use crate::api::ApiError;
use crate::auth::caller::MobileConfig;
use crate::state::AppState;

const SETTING: &str = "mobile";

#[derive(Serialize, Deserialize, Default)]
struct Stored {
    #[serde(default)]
    enabled: bool,
    #[serde(default)]
    tailnet_host: Option<String>,
}

/// Checks and normalises what the desktop sends. The host is a bare MagicDNS name
/// (`mac.tail1234.ts.net`): no scheme, port or path; it may be empty only while off.
pub fn validate(enabled: bool, host: Option<&str>) -> Result<MobileConfig, String> {
    let host = host
        .map(|h| h.trim().to_ascii_lowercase())
        .filter(|h| !h.is_empty());
    let Some(host) = host else {
        return if enabled {
            Err("set the tailnet name (*.ts.net) before turning mobile access on".into())
        } else {
            Ok(MobileConfig {
                enabled,
                tailnet_host: None,
            })
        };
    };
    let label_ok = |l: &str| {
        !l.is_empty()
            && l.len() <= 63
            && !l.starts_with('-')
            && !l.ends_with('-')
            && l.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    };
    if host.contains("://") || host.contains('/') {
        return Err("the tailnet name has no scheme or path, e.g. mac.tail1234.ts.net".into());
    }
    if host.contains(':') {
        return Err("the tailnet name has no port".into());
    }
    let labels: Vec<&str> = host.split('.').collect();
    if host.len() > 253
        || labels.len() < 4
        || !host.ends_with(".ts.net")
        || !labels.iter().all(|l| label_ok(l))
    {
        return Err("the tailnet name must be a *.ts.net name, e.g. mac.tail1234.ts.net".into());
    }
    Ok(MobileConfig {
        enabled,
        tailnet_host: Some(host),
    })
}

/// Loads the saved switch into the snapshot at start-up. Off when nothing (or nothing valid)
/// is saved.
pub async fn load(app: &AppState) {
    let stored: Option<Stored> = match app.store.setting(SETTING).await {
        Ok(v) => v,
        Err(e) => {
            tracing::warn!("could not read the mobile setting: {e}");
            None
        }
    };
    if let Some(s) = stored {
        match validate(s.enabled, s.tailnet_host.as_deref()) {
            Ok(config) => app.set_mobile_config(config),
            Err(e) => tracing::warn!("ignoring the saved mobile setting: {e}"),
        }
    }
}

#[derive(Serialize)]
pub struct MobileView {
    enabled: bool,
    tailnet_host: Option<String>,
    /// The command that publishes the daemon on the tailnet (shown to copy).
    serve_command: String,
    /// When a paired device last called the daemon (RFC 3339), if any did.
    last_remote_at: Option<String>,
}

async fn view(app: &AppState) -> Result<MobileView, ApiError> {
    let config = app.mobile_config();
    let last_remote_at = app
        .devices
        .list()
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .into_iter()
        .filter(|d| d.revoked_at.is_none())
        .filter_map(|d| d.last_seen_at)
        .max();
    Ok(MobileView {
        enabled: config.enabled,
        tailnet_host: config.tailnet_host,
        serve_command: format!("tailscale serve --bg {}", app.config.addr.port()),
        last_remote_at,
    })
}

/// `GET /api/v1/mobile`
pub async fn get(State(app): State<AppState>) -> Result<Json<MobileView>, ApiError> {
    Ok(Json(view(&app).await?))
}

#[derive(Deserialize)]
pub struct PutBody {
    enabled: bool,
    #[serde(default)]
    tailnet_host: Option<String>,
}

/// `PUT /api/v1/mobile`: saves, then swaps the snapshot (the next request sees it).
pub async fn put(
    State(app): State<AppState>,
    Json(body): Json<PutBody>,
) -> Result<Json<MobileView>, ApiError> {
    let config =
        validate(body.enabled, body.tailnet_host.as_deref()).map_err(ApiError::bad_request)?;
    app.store
        .set_setting(
            SETTING,
            &Stored {
                enabled: config.enabled,
                tailnet_host: config.tailnet_host.clone(),
            },
        )
        .await?;
    app.set_mobile_config(config);
    Ok(Json(view(&app).await?))
}

/// `GET /m`: the app lives under `/m/` (relative asset URLs).
pub async fn serve_root() -> Redirect {
    Redirect::permanent("/m/")
}

/// What the phone page may load: itself only. No inline script, no eval, no plugins, no framing;
/// styles allow inline because React sets `style` attributes. Images may be `data:`/`blob:`
/// (pasted attachments); `connect-src 'self'` covers the API and its live socket.
const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; \
object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/// Headers on every `/m` answer, whatever its status.
fn harden(res: &mut Response) {
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(CSP),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
}

/// `GET /m/` and `/m/*`: the built mobile app. 404 with the switch off, 503 when the folder
/// is not built, a missing path with no extension falls back to `index.html` (SPA routes).
/// The page itself is never stored (the device token sits in `localStorage`); hashed assets are
/// immutable; the worker and the manifest are revalidated.
pub async fn serve(State(app): State<AppState>, path: Option<Path<String>>) -> Response {
    let mut res = serve_file(&app, path).await;
    harden(&mut res);
    res
}

async fn serve_file(app: &AppState, path: Option<Path<String>>) -> Response {
    if !app.mobile_config().enabled {
        return StatusCode::NOT_FOUND.into_response();
    }
    let Some(dir) = app.mobile_dir().filter(|d| d.join("index.html").is_file()) else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            "the mobile app is not built",
        )
            .into_response();
    };
    let rel = path.map(|Path(p)| p).unwrap_or_default();
    let rel = rel.trim_start_matches('/');
    let spa = !rel.rsplit('/').next().unwrap_or("").contains('.');
    let asset = rel.starts_with("assets/");
    let res = fetch(&dir, rel).await;
    let (res, index) = match res {
        Some(r) if r.status().is_success() => (r, rel.is_empty() || rel == "index.html"),
        _ if spa => (
            fetch(&dir, "index.html")
                .await
                .unwrap_or_else(|| StatusCode::NOT_FOUND.into_response()),
            true,
        ),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    let mut res = res;
    if res.status().is_success() {
        let cache = if index {
            "no-store"
        } else if asset {
            "public, max-age=31536000, immutable"
        } else {
            "no-cache"
        };
        res.headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    }
    res
}

async fn fetch(dir: &std::path::Path, rel: &str) -> Option<Response> {
    let uri: Uri = format!("/{rel}").parse().ok()?;
    let req = Request::builder().uri(uri).body(Body::empty()).ok()?;
    let res = ServeDir::new(dir).try_call(req).await.ok()?;
    Some(res.map(Body::new))
}

#[cfg(test)]
mod tests {
    use axum::Router;
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::api::router;
    use crate::store::Store;

    const TAILNET: &str = "mac.tail1.ts.net";

    async fn setup(dir: Option<std::path::PathBuf>) -> (AppState, Router) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-mobile-{}", uuid::Uuid::new_v4())),
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        state.set_mobile_dir(dir);
        let app = router(state.clone());
        (state, app)
    }

    fn built_dir() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("delilah-dist-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(d.join("assets")).unwrap();
        std::fs::write(d.join("index.html"), "<html>m</html>").unwrap();
        std::fs::write(d.join("sw.js"), "//sw").unwrap();
        std::fs::write(d.join("assets/app-abc123.js"), "console.log(1)").unwrap();
        d
    }

    async fn call(
        app: &Router,
        method: &str,
        uri: &str,
        headers: &[(&str, &str)],
        body: Option<Value>,
    ) -> (StatusCode, axum::http::HeaderMap, String) {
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
        let (status, h) = (res.status(), res.headers().clone());
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (status, h, String::from_utf8_lossy(&bytes).into_owned())
    }

    const REMOTE: &[(&str, &str)] = &[("host", TAILNET), ("x-forwarded-for", "100.64.0.2")];

    #[test]
    fn validation_accepts_a_tailnet_name_and_refuses_the_rest() {
        let ok = validate(true, Some(" Mac.Tail1.TS.net ")).unwrap();
        assert_eq!(ok.tailnet_host.as_deref(), Some(TAILNET));
        assert!(ok.enabled);
        for bad in [
            "https://mac.tail1.ts.net",
            "mac.tail1.ts.net:8443",
            "mac.tail1.ts.net/m",
            "mac.example.com",
            "ts.net",
            "tail1.ts.net",
            "-a.tail1.ts.net",
            "a b.tail1.ts.net",
        ] {
            assert!(validate(true, Some(bad)).is_err(), "{bad}");
            assert!(validate(false, Some(bad)).is_err(), "{bad}");
        }
        assert!(validate(true, None).is_err());
        assert!(validate(true, Some("  ")).is_err());
        assert_eq!(validate(false, None).unwrap(), MobileConfig::default());
    }

    #[tokio::test]
    async fn put_updates_the_snapshot_at_once_and_get_reads_it() {
        let (state, app) = setup(None).await;
        let (s, _, b) = call(&app, "GET", "/api/v1/mobile", &[], None).await;
        assert_eq!(s, StatusCode::OK);
        let v: Value = serde_json::from_str(&b).unwrap();
        assert_eq!(v["enabled"], false);
        assert!(
            v["serve_command"]
                .as_str()
                .unwrap()
                .starts_with("tailscale serve")
        );
        assert_eq!(v["last_remote_at"], Value::Null);

        let (s, _, _) = call(&app, "GET", "/m/", &[("host", TAILNET)], None).await;
        assert_eq!(s, StatusCode::FORBIDDEN, "off: the tailnet host is refused");

        let body = json!({"enabled": true, "tailnet_host": TAILNET});
        let (s, _, b) = call(&app, "PUT", "/api/v1/mobile", &[], Some(body)).await;
        assert_eq!(s, StatusCode::OK, "{b}");
        assert!(state.mobile_config().enabled);
        // The very next request from the tailnet is let past the guard (token needed).
        let (s, _, _) = call(&app, "GET", "/api/v1/tasks", REMOTE, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);

        let (s, _, _) = call(
            &app,
            "PUT",
            "/api/v1/mobile",
            &[],
            Some(json!({"enabled": false, "tailnet_host": TAILNET})),
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        let (s, _, _) = call(&app, "GET", "/api/v1/tasks", REMOTE, None).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn put_rejects_invalid_input_and_keeps_the_old_value() {
        let (state, app) = setup(None).await;
        for body in [
            json!({"enabled": true}),
            json!({"enabled": true, "tailnet_host": "https://mac.tail1.ts.net"}),
            json!({"enabled": false, "tailnet_host": "mac.tail1.ts.net:1"}),
        ] {
            let (s, _, _) = call(&app, "PUT", "/api/v1/mobile", &[], Some(body)).await;
            assert_eq!(s, StatusCode::BAD_REQUEST);
        }
        assert_eq!(state.mobile_config(), MobileConfig::default());
    }

    #[tokio::test]
    async fn the_saved_switch_is_loaded_at_startup() {
        let (state, app) = setup(None).await;
        let body = json!({"enabled": true, "tailnet_host": TAILNET});
        call(&app, "PUT", "/api/v1/mobile", &[], Some(body)).await;
        let again = AppState::new(state.store.clone(), (*state.config).clone());
        assert!(!again.mobile_config().enabled);
        load(&again).await;
        assert!(again.mobile_config().enabled);
        assert_eq!(again.mobile_config().tailnet_host.as_deref(), Some(TAILNET));
    }

    #[tokio::test]
    async fn a_device_cannot_read_or_change_the_switch() {
        let (state, app) = setup(None).await;
        state.set_mobile_config(MobileConfig {
            enabled: true,
            tailnet_host: Some(TAILNET.into()),
        });
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        let auth = format!("Bearer {token}");
        let h = [("host", TAILNET), ("authorization", auth.as_str())];
        let (s, _, _) = call(&app, "GET", "/api/v1/mobile", &h, None).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let body = json!({"enabled": false, "tailnet_host": TAILNET});
        let (s, _, _) = call(&app, "PUT", "/api/v1/mobile", &h, Some(body)).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        assert!(state.mobile_config().enabled);
    }

    #[tokio::test]
    async fn mobile_off_is_a_404_for_m() {
        let (_, app) = setup(Some(built_dir())).await;
        let (s, _, _) = call(&app, "GET", "/m/", &[], None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        let (s, _, _) = call(&app, "GET", "/m/assets/app-abc123.js", &[], None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn a_missing_build_is_a_503() {
        for dir in [
            None,
            Some(std::env::temp_dir().join("delilah-no-such-dist")),
        ] {
            let (state, app) = setup(dir).await;
            state.set_mobile_config(MobileConfig {
                enabled: true,
                tailnet_host: Some(TAILNET.into()),
            });
            let (s, _, _) = call(&app, "GET", "/m/", REMOTE, None).await;
            assert_eq!(s, StatusCode::SERVICE_UNAVAILABLE);
        }
    }

    #[tokio::test]
    async fn m_serves_the_app_without_a_token_with_the_right_caching() {
        let (state, app) = setup(Some(built_dir())).await;
        state.set_mobile_config(MobileConfig {
            enabled: true,
            tailnet_host: Some(TAILNET.into()),
        });
        let cache =
            |h: &axum::http::HeaderMap| h[header::CACHE_CONTROL].to_str().unwrap().to_string();

        let (s, h, b) = call(&app, "GET", "/m/", REMOTE, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(b, "<html>m</html>");
        assert_eq!(cache(&h), "no-store");

        let (s, h, _) = call(&app, "GET", "/m/assets/app-abc123.js", REMOTE, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(cache(&h), "public, max-age=31536000, immutable");

        let (s, h, _) = call(&app, "GET", "/m/sw.js", REMOTE, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(cache(&h), "no-cache");

        // A client route falls back to the shell; a missing file does not.
        let (s, h, b) = call(&app, "GET", "/m/task/ABC-1", REMOTE, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(b, "<html>m</html>");
        assert_eq!(cache(&h), "no-store");
        let (s, _, _) = call(&app, "GET", "/m/assets/nope.js", REMOTE, None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);

        // `/m` goes to `/m/`; the API next to it still needs a token.
        let (s, h, _) = call(&app, "GET", "/m", REMOTE, None).await;
        assert!(s.is_redirection());
        assert_eq!(h[header::LOCATION], "/m/");
        let (s, _, _) = call(&app, "GET", "/api/v1/tasks", REMOTE, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn m_sends_security_headers_and_never_stores_the_html() {
        let (state, app) = setup(Some(built_dir())).await;
        state.set_mobile_config(MobileConfig {
            enabled: true,
            tailnet_host: Some(TAILNET.into()),
        });
        let text = |h: &axum::http::HeaderMap, k: &str| h[k].to_str().unwrap().to_string();

        // The page: no store (the token sits in localStorage), a CSP that allows only itself.
        for uri in ["/m/", "/m/index.html", "/m/task/ABC-1"] {
            let (s, h, _) = call(&app, "GET", uri, REMOTE, None).await;
            assert_eq!(s, StatusCode::OK, "{uri}");
            assert_eq!(text(&h, "cache-control"), "no-store", "{uri}");
            assert_eq!(text(&h, "x-content-type-options"), "nosniff", "{uri}");
            assert_eq!(text(&h, "referrer-policy"), "no-referrer", "{uri}");
            let csp = text(&h, "content-security-policy");
            for part in [
                "default-src 'self'",
                "script-src 'self'",
                "connect-src 'self'",
                "worker-src 'self'",
                "manifest-src 'self'",
                "object-src 'none'",
                "base-uri 'none'",
                "frame-ancestors 'none'",
            ] {
                assert!(csp.contains(part), "{uri}: {part} in {csp}");
            }
            assert!(!csp.contains("unsafe-eval"), "{csp}");
            assert!(!csp.contains("script-src 'self' 'unsafe-inline'"), "{csp}");
        }

        // Assets, the worker and the manifest keep working: same headers, their own caching.
        for (uri, cache) in [
            (
                "/m/assets/app-abc123.js",
                "public, max-age=31536000, immutable",
            ),
            ("/m/sw.js", "no-cache"),
        ] {
            let (s, h, _) = call(&app, "GET", uri, REMOTE, None).await;
            assert_eq!(s, StatusCode::OK, "{uri}");
            assert_eq!(text(&h, "cache-control"), cache, "{uri}");
            assert_eq!(text(&h, "x-content-type-options"), "nosniff", "{uri}");
            assert!(h.contains_key("content-security-policy"), "{uri}");
        }

        // A miss carries nosniff too, and the switch off still serves nothing.
        let (s, h, _) = call(&app, "GET", "/m/assets/nope.js", REMOTE, None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        assert_eq!(text(&h, "x-content-type-options"), "nosniff");
    }

    #[tokio::test]
    async fn m_does_not_leave_the_folder() {
        let (state, app) = setup(Some(built_dir())).await;
        state.set_mobile_config(MobileConfig {
            enabled: true,
            tailnet_host: Some(TAILNET.into()),
        });
        for uri in [
            "/m/../Cargo.toml",
            "/m/%2e%2e/Cargo.toml",
            "/m/..%2f..%2fetc/passwd",
        ] {
            let (_, _, b) = call(&app, "GET", uri, REMOTE, None).await;
            assert!(!b.contains("[package]") && !b.contains("root:"), "{uri}");
        }
    }
}
