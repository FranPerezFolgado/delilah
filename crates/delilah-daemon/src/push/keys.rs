//! The daemon's VAPID key pair, made once and kept in the secrets store (the Keychain in
//! the daemon, memory in tests). Only the private key is stored; the public one is derived.

use ct_codecs::{Base64UrlSafeNoPadding, Encoder};
use web_push::VapidSignatureBuilder;

use crate::secrets::Secrets;

const ACCOUNT: &str = "vapid-private-key";

/// The key pair, both URL-safe base64 without padding.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Vapid {
    pub private: String,
    /// Uncompressed P-256 point: what the browser's `applicationServerKey` takes.
    pub public: String,
}

fn from_private(private: &str) -> Option<Vapid> {
    let builder = VapidSignatureBuilder::from_base64_no_sub(private).ok()?;
    let public = Base64UrlSafeNoPadding::encode_to_string(builder.get_public_key()).ok()?;
    Some(Vapid {
        private: private.to_string(),
        public,
    })
}

fn generate() -> Vapid {
    loop {
        // A random 32-byte scalar is a valid key but for a negligible chance: try again.
        let bytes: [u8; 32] = rand::random();
        if let Ok(private) = Base64UrlSafeNoPadding::encode_to_string(bytes)
            && let Some(v) = from_private(&private)
        {
            return v;
        }
    }
}

/// The stored key pair, or a new one saved first. An unreadable stored key is replaced
/// (the subscriptions made with the old one stop working and the phones subscribe again).
pub fn load_or_create(secrets: &Secrets) -> Result<Vapid, String> {
    if let Some(v) = secrets.get(ACCOUNT).and_then(|p| from_private(&p)) {
        return Ok(v);
    }
    let v = generate();
    secrets.set(ACCOUNT, &v.private)?;
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pair_is_made_once_and_kept() {
        let secrets = Secrets::Memory(Default::default());
        let first = load_or_create(&secrets).unwrap();
        assert_eq!(load_or_create(&secrets).unwrap(), first);
        assert_eq!(
            secrets.get(ACCOUNT).as_deref(),
            Some(first.private.as_str())
        );
    }

    #[test]
    fn the_public_key_is_an_uncompressed_p256_point() {
        use ct_codecs::Decoder;
        let v = load_or_create(&Secrets::Memory(Default::default())).unwrap();
        let raw = Base64UrlSafeNoPadding::decode_to_vec(&v.public, None).unwrap();
        assert_eq!(raw.len(), 65);
        assert_eq!(raw[0], 4);
    }

    #[test]
    fn two_stores_get_different_keys_and_a_bad_stored_key_is_replaced() {
        let a = load_or_create(&Secrets::Memory(Default::default())).unwrap();
        let b = load_or_create(&Secrets::Memory(Default::default())).unwrap();
        assert_ne!(a.private, b.private);

        let broken = Secrets::Memory(Default::default());
        broken.set(ACCOUNT, "not a key").unwrap();
        let fresh = load_or_create(&broken).unwrap();
        assert_eq!(broken.get(ACCOUNT).as_deref(), Some(fresh.private.as_str()));
    }
}
