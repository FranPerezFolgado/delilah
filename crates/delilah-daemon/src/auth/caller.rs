//! Who is calling: a local tool (CLI, hooks, desktop app) or a paired device. The guard in
//! `api.rs` decides and puts a [`Caller`] in the request's extensions; handlers and the
//! class layer read it from there.

use axum::extract::FromRequestParts;
use axum::http::header::{self, HeaderMap};
use axum::http::request::Parts;

use crate::api::ApiError;

/// The subprotocol the sockets speak; a device sends its token as the second one
/// (`Sec-WebSocket-Protocol: delilah.v1, <token>`) because browsers cannot set headers.
pub const WS_PROTOCOL: &str = "delilah.v1";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Caller {
    /// Loopback host and no proxy marker: today's rules, no token.
    Local,
    /// A remote caller that showed a valid device token.
    Device { id: String, name: String },
}

impl Caller {
    pub fn is_device(&self) -> bool {
        matches!(self, Caller::Device { .. })
    }
}

/// Extractor for routes only a device can use: 404 for a local caller.
#[derive(Debug, Clone)]
pub struct DeviceCaller {
    pub id: String,
    pub name: String,
}

impl<S: Send + Sync> FromRequestParts<S> for DeviceCaller {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, Self::Rejection> {
        match parts.extensions.get::<Caller>() {
            Some(Caller::Device { id, name }) => Ok(DeviceCaller {
                id: id.clone(),
                name: name.clone(),
            }),
            _ => Err(ApiError::not_found("this route is for paired devices")),
        }
    }
}

/// Whether a request is a device's, by its extensions. A request with no caller is not.
pub fn is_device(ext: &axum::http::Extensions) -> bool {
    ext.get::<Caller>().is_some_and(Caller::is_device)
}

/// The mobile switch and the tailnet name, as the classifier reads them on each request.
/// Off by default; `AppState::set_mobile_config` changes it with no restart.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MobileConfig {
    pub enabled: bool,
    pub tailnet_host: Option<String>,
}

impl MobileConfig {
    /// Whether `host` (a `Host` header value, port allowed) is the tailnet name while the
    /// switch is on. Always false with the switch off.
    pub fn is_tailnet_host(&self, host: &str) -> bool {
        self.enabled
            && self
                .tailnet_host
                .as_deref()
                .is_some_and(|t| !t.is_empty() && host_name(host).eq_ignore_ascii_case(t))
    }
}

/// Headers a reverse proxy (`tailscale serve`) adds: a request with any of them did not
/// come straight from the loopback, whatever its `Host` says.
pub fn has_proxy_marker(headers: &HeaderMap) -> bool {
    headers.keys().any(|name| {
        let n = name.as_str();
        n == "x-forwarded-for"
            || n == "x-forwarded-host"
            || n == "forwarded"
            || n.starts_with("tailscale-user-")
    })
}

/// The name part of a `Host` value: no port, no brackets.
pub fn host_name(host: &str) -> &str {
    match host.strip_prefix('[') {
        Some(rest) => rest.split(']').next().unwrap_or(""),
        None => host.rsplit_once(':').map_or(host, |(name, _)| name),
    }
}

/// The host of an `Origin` value (`https://mac.tail.ts.net:8443` -> `mac.tail.ts.net`).
pub fn origin_host(origin: &str) -> Option<&str> {
    let rest = origin.split_once("://")?.1;
    let authority = rest.split(['/', '?', '#']).next()?;
    // A userinfo part could disguise the host.
    if authority.contains('@') {
        return None;
    }
    Some(host_name(authority))
}

/// The device token of a request: `Authorization: Bearer`, or the subprotocol after
/// `delilah.v1` in `Sec-WebSocket-Protocol`.
pub fn token_of(headers: &HeaderMap) -> Option<&str> {
    if let Some(value) = headers.get(header::AUTHORIZATION) {
        let value = value.to_str().ok()?;
        let (scheme, token) = value.split_once(' ')?;
        return (scheme.eq_ignore_ascii_case("bearer") && !token.trim().is_empty())
            .then(|| token.trim());
    }
    headers
        .get_all(header::SEC_WEBSOCKET_PROTOCOL)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .find(|p| !p.is_empty() && *p != WS_PROTOCOL)
}

#[cfg(test)]
mod tests {
    use axum::http::HeaderValue;

    use super::*;

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.append(*k, HeaderValue::from_str(v).unwrap());
        }
        h
    }

    #[test]
    fn proxy_markers_are_recognised() {
        for marker in [
            "x-forwarded-for",
            "x-forwarded-host",
            "forwarded",
            "tailscale-user-login",
            "tailscale-user-name",
            "tailscale-user-profile-pic",
        ] {
            assert!(has_proxy_marker(&headers(&[(marker, "x")])), "{marker}");
        }
        assert!(!has_proxy_marker(&headers(&[("host", "127.0.0.1")])));
    }

    #[test]
    fn tokens_come_from_bearer_or_the_subprotocol() {
        let bearer = headers(&[("authorization", "Bearer dlh_abc")]);
        assert_eq!(token_of(&bearer), Some("dlh_abc"));
        let ws = headers(&[("sec-websocket-protocol", "delilah.v1, dlh_abc")]);
        assert_eq!(token_of(&ws), Some("dlh_abc"));
        let only_proto = headers(&[("sec-websocket-protocol", "delilah.v1")]);
        assert_eq!(token_of(&only_proto), None);
        assert_eq!(token_of(&headers(&[("authorization", "Basic x")])), None);
        assert_eq!(token_of(&HeaderMap::new()), None);
    }

    #[test]
    fn hosts_and_origins_are_compared_by_name() {
        let mobile = MobileConfig {
            enabled: true,
            tailnet_host: Some("mac.tail1.ts.net".into()),
        };
        assert!(mobile.is_tailnet_host("MAC.tail1.ts.net"));
        assert!(mobile.is_tailnet_host("mac.tail1.ts.net:8443"));
        assert!(!mobile.is_tailnet_host("evil.example"));
        assert!(!MobileConfig::default().is_tailnet_host("mac.tail1.ts.net"));
        assert_eq!(
            origin_host("https://mac.tail1.ts.net:8443"),
            Some("mac.tail1.ts.net")
        );
        assert_eq!(
            origin_host("http://mac.tail1.ts.net/x"),
            Some("mac.tail1.ts.net")
        );
        assert_eq!(origin_host("https://mac.tail1.ts.net@evil.com"), None);
        assert_eq!(origin_host("null"), None);
    }
}
