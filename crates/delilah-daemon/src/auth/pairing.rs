//! In-memory pairing (6-digit code + URL secret) and the redeem rate limit.
//!
//! One pairing is open at a time; starting another replaces it. It dies when redeemed,
//! after 5 minutes or after 5 wrong tries. Time is passed in (`now`) so tests don't sleep.

use std::collections::{HashMap, VecDeque};
use std::time::{Duration, Instant};

use rand::Rng;

pub const PAIRING_TTL: Duration = Duration::from_secs(5 * 60);
pub const MAX_WRONG_TRIES: u32 = 5;
const RATE_WINDOW: Duration = Duration::from_secs(60);
const PER_SOURCE_LIMIT: usize = 5;
const GLOBAL_LIMIT: usize = 20;

/// What the desktop shows: the code to type and the secret that goes in the QR fragment.
#[derive(Debug, Clone)]
pub struct StartedPairing {
    pub code: String,
    pub secret: String,
    pub expires_in: Duration,
}

/// What the phone presents.
#[derive(Debug, Clone, Copy)]
pub enum Credential<'a> {
    Code(&'a str),
    Secret(&'a str),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RedeemOutcome {
    /// Credential matched; the pairing is consumed.
    Paired,
    /// Wrong, expired, used or no open pairing (HTTP 401).
    Invalid,
    /// Too many attempts from this source or overall (HTTP 429).
    RateLimited,
}

struct Open {
    code: String,
    secret: String,
    expires_at: Instant,
    wrong: u32,
}

#[derive(Default)]
pub struct Pairings {
    open: Option<Open>,
    per_source: HashMap<String, VecDeque<Instant>>,
    global: VecDeque<Instant>,
}

/// Rate-limit key: `Tailscale-User-Login`, else `X-Forwarded-For` (first hop), else a shared
/// bucket for requests that carry neither.
pub fn source_key(login: Option<&str>, forwarded_for: Option<&str>) -> String {
    let clean = |s: &str| s.trim().to_string();
    if let Some(l) = login.map(clean).filter(|s| !s.is_empty()) {
        return format!("login:{l}");
    }
    if let Some(f) = forwarded_for
        .and_then(|v| v.split(',').next())
        .map(clean)
        .filter(|s| !s.is_empty())
    {
        return format!("ip:{f}");
    }
    "unknown".to_string()
}

fn ct_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let mut diff = (a.len() ^ b.len()) as u8 | ((a.len() ^ b.len()) >> 8) as u8;
    for i in 0..a.len().max(b.len()) {
        diff |= a.get(i).copied().unwrap_or(0) ^ b.get(i).copied().unwrap_or(0);
    }
    diff == 0
}

fn prune(q: &mut VecDeque<Instant>, now: Instant) {
    while q
        .front()
        .is_some_and(|t| now.saturating_duration_since(*t) >= RATE_WINDOW)
    {
        q.pop_front();
    }
}

impl Pairings {
    pub fn new() -> Self {
        Self::default()
    }

    /// Opens a new pairing, closing the previous one.
    pub fn start(&mut self, now: Instant) -> StartedPairing {
        use rand::distr::Alphanumeric;
        let mut rng = rand::rng();
        let code = format!("{:06}", rng.random_range(0..1_000_000u32));
        let secret: String = (&mut rng)
            .sample_iter(Alphanumeric)
            .take(32)
            .map(char::from)
            .collect();
        self.open = Some(Open {
            code: code.clone(),
            secret: secret.clone(),
            expires_at: now + PAIRING_TTL,
            wrong: 0,
        });
        StartedPairing {
            code,
            secret,
            expires_in: PAIRING_TTL,
        }
    }

    /// Counts the attempt against the limits, then checks the credential.
    pub fn redeem(&mut self, now: Instant, source: &str, cred: Credential<'_>) -> RedeemOutcome {
        prune(&mut self.global, now);
        let q = self.per_source.entry(source.to_string()).or_default();
        prune(q, now);
        if q.len() >= PER_SOURCE_LIMIT || self.global.len() >= GLOBAL_LIMIT {
            return RedeemOutcome::RateLimited;
        }
        q.push_back(now);
        self.global.push_back(now);
        // Keep the map from growing with idle sources.
        self.per_source.retain(|_, q| {
            prune(q, now);
            !q.is_empty()
        });

        let Some(open) = self.open.as_mut() else {
            return RedeemOutcome::Invalid;
        };
        if now >= open.expires_at {
            self.open = None;
            return RedeemOutcome::Invalid;
        }
        let ok = match cred {
            Credential::Code(c) => ct_eq(&open.code, c),
            Credential::Secret(s) => ct_eq(&open.secret, s),
        };
        if ok {
            self.open = None;
            return RedeemOutcome::Paired;
        }
        open.wrong += 1;
        if open.wrong >= MAX_WRONG_TRIES {
            self.open = None;
        }
        RedeemOutcome::Invalid
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wrong(p: &StartedPairing) -> String {
        if p.code == "000000" {
            "000001".into()
        } else {
            "000000".into()
        }
    }

    #[test]
    fn code_is_six_digits_and_secret_is_long() {
        let mut p = Pairings::new();
        let s = p.start(Instant::now());
        assert_eq!(s.code.len(), 6);
        assert!(s.code.chars().all(|c| c.is_ascii_digit()));
        assert!(s.secret.len() >= 32);
        assert_eq!(s.expires_in, Duration::from_secs(300));
    }

    #[test]
    fn code_and_secret_each_redeem_once() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let s = p.start(t);
        assert_eq!(
            p.redeem(t, "a", Credential::Code(&s.code)),
            RedeemOutcome::Paired
        );
        assert_eq!(
            p.redeem(t, "a", Credential::Code(&s.code)),
            RedeemOutcome::Invalid
        );
        let s = p.start(t);
        assert_eq!(
            p.redeem(t, "a", Credential::Secret(&s.secret)),
            RedeemOutcome::Paired
        );
        assert_eq!(
            p.redeem(t, "a", Credential::Secret(&s.secret)),
            RedeemOutcome::Invalid
        );
    }

    #[test]
    fn expires_after_five_minutes() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let s = p.start(t);
        let late = t + PAIRING_TTL;
        assert_eq!(
            p.redeem(late, "a", Credential::Code(&s.code)),
            RedeemOutcome::Invalid
        );
        // Still valid just before.
        let s = p.start(t);
        let ok = t + PAIRING_TTL - Duration::from_secs(1);
        assert_eq!(
            p.redeem(ok, "a", Credential::Code(&s.code)),
            RedeemOutcome::Paired
        );
    }

    #[test]
    fn no_open_pairing_is_invalid() {
        let mut p = Pairings::new();
        assert_eq!(
            p.redeem(Instant::now(), "a", Credential::Code("123456")),
            RedeemOutcome::Invalid
        );
    }

    #[test]
    fn dies_after_five_wrong_tries() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let s = p.start(t);
        let bad = wrong(&s);
        // Spread over sources and minutes so the rate limit is not what stops us.
        for i in 0..5 {
            let src = format!("s{i}");
            assert_eq!(
                p.redeem(t, &src, Credential::Code(&bad)),
                RedeemOutcome::Invalid
            );
        }
        assert_eq!(
            p.redeem(t, "s9", Credential::Code(&s.code)),
            RedeemOutcome::Invalid
        );
    }

    #[test]
    fn four_wrong_tries_still_allow_the_right_one() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let s = p.start(t);
        let bad = wrong(&s);
        for i in 0..4 {
            p.redeem(t, &format!("s{i}"), Credential::Code(&bad));
        }
        assert_eq!(
            p.redeem(t, "s9", Credential::Code(&s.code)),
            RedeemOutcome::Paired
        );
    }

    #[test]
    fn new_pairing_replaces_the_open_one() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let first = p.start(t);
        let second = p.start(t);
        if first.code != second.code {
            assert_eq!(
                p.redeem(t, "a", Credential::Code(&first.code)),
                RedeemOutcome::Invalid
            );
        }
        assert_eq!(
            p.redeem(t, "b", Credential::Secret(&first.secret)),
            RedeemOutcome::Invalid
        );
        assert_eq!(
            p.redeem(t, "c", Credential::Secret(&second.secret)),
            RedeemOutcome::Paired
        );
    }

    #[test]
    fn per_source_limit_is_five_per_minute() {
        let t = Instant::now();
        let mut p = Pairings::new();
        let s = p.start(t);
        let bad = wrong(&s);
        for _ in 0..4 {
            assert_eq!(
                p.redeem(t, "a", Credential::Code(&bad)),
                RedeemOutcome::Invalid
            );
        }
        // 5th is still processed (and is wrong), the 6th is limited, even with the right code.
        let _ = p.start(t);
        assert_eq!(
            p.redeem(t, "a", Credential::Code(&bad)),
            RedeemOutcome::Invalid
        );
        let s2 = p.start(t);
        assert_eq!(
            p.redeem(t, "a", Credential::Code(&s2.code)),
            RedeemOutcome::RateLimited
        );
        // Another source is unaffected; after the window the first is free again.
        assert_eq!(
            p.redeem(t, "b", Credential::Code(&s2.code)),
            RedeemOutcome::Paired
        );
        let s3 = p.start(t);
        let later = t + Duration::from_secs(61);
        assert_eq!(
            p.redeem(later, "a", Credential::Code(&s3.code)),
            RedeemOutcome::Paired
        );
    }

    #[test]
    fn global_limit_is_twenty_per_minute() {
        let t = Instant::now();
        let mut p = Pairings::new();
        for i in 0..20 {
            let s = p.start(t);
            let src = format!("s{i}");
            assert_eq!(
                p.redeem(t, &src, Credential::Code(&wrong(&s))),
                RedeemOutcome::Invalid
            );
        }
        let s = p.start(t);
        assert_eq!(
            p.redeem(t, "fresh", Credential::Code(&s.code)),
            RedeemOutcome::RateLimited
        );
        let later = t + Duration::from_secs(61);
        assert_eq!(
            p.redeem(later, "fresh", Credential::Code(&s.code)),
            RedeemOutcome::Paired
        );
    }

    #[test]
    fn source_key_prefers_login_then_forwarded_for() {
        assert_eq!(source_key(Some("a@x"), Some("1.2.3.4")), "login:a@x");
        assert_eq!(source_key(None, Some("1.2.3.4, 5.6.7.8")), "ip:1.2.3.4");
        assert_eq!(source_key(Some(" "), None), "unknown");
        assert_eq!(source_key(None, None), "unknown");
    }

    #[test]
    fn ct_eq_compares_whole_strings() {
        assert!(ct_eq("123456", "123456"));
        assert!(!ct_eq("123456", "123457"));
        assert!(!ct_eq("123456", "12345"));
        assert!(!ct_eq("", "1"));
    }
}
