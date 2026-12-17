//! Tokens, hashing, the device login check and rate limits.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;
use axum::http::HeaderMap;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand_core::{OsRng, RngCore};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::error::ApiError;
use crate::AppState;

/// A new random 256-bit secret as URL-safe text (device tokens, pairing codes).
pub fn new_secret() -> String {
    let mut b = [0u8; 32];
    OsRng.fill_bytes(&mut b);
    URL_SAFE_NO_PAD.encode(b)
}

/// Only hashes of tokens and codes are stored. They are random 256-bit
/// values, so a plain SHA-256 is enough (no password-style hashing needed).
pub fn hash_secret(secret: &str) -> Vec<u8> {
    Sha256::digest(secret.as_bytes()).to_vec()
}

/// Constant-time comparison of two secrets (via their hashes, so lengths match).
pub fn secrets_equal(a: &str, b: &str) -> bool {
    hash_secret(a).ct_eq(&hash_secret(b)).into()
}

/// A logged-in device. Taken from `Authorization: Bearer <token>` only;
/// cookies are never read, so cross-site request forgery has nothing to use.
pub struct Device {
    pub id: uuid::Uuid,
}

impl FromRequestParts<AppState> for Device {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .filter(|t| !t.is_empty() && t.len() <= 128)
            .ok_or(ApiError::Unauthorized)?;
        let db = state.db()?;
        let row: Option<(uuid::Uuid,)> =
            sqlx::query_as("SELECT id FROM devices WHERE token_hash = $1 AND revoked_at IS NULL")
                .bind(hash_secret(token))
                .fetch_optional(db)
                .await?;
        row.map(|(id,)| Device { id }).ok_or(ApiError::Unauthorized)
    }
}

/// The caller's address, for rate limits. Railway's edge writes the real address in
/// `X-Real-IP` (read only when `trust_proxy` is on). `X-Forwarded-For` is never read: the attack
/// run of 2026-12-17 got round the limits with a made-up one.
pub fn client_key(
    headers: &HeaderMap,
    parts_ext: Option<&ConnectInfo<SocketAddr>>,
    trust_proxy: bool,
) -> String {
    if trust_proxy {
        if let Some(ip) = headers
            .get("x-real-ip")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<std::net::IpAddr>().ok())
        {
            return ip.to_string();
        }
    }
    parts_ext
        .map(|c| c.0.ip().to_string())
        .unwrap_or_else(|| "unknown".into())
}

/// (caller, limit name) → (window start, count)
type Windows = HashMap<(String, &'static str), (Instant, u32)>;

/// Fixed-window rate limits, kept in memory (one server, one owner).
#[derive(Default)]
pub struct Limiter {
    windows: Mutex<Windows>,
}

#[derive(Clone, Copy)]
pub struct Limit {
    pub name: &'static str,
    pub max: u32,
    pub per: Duration,
}

/// Setup and pairing: a guesser gets 10 tries a minute per address.
pub const SENSITIVE: Limit = Limit {
    name: "sensitive",
    max: 10,
    per: Duration::from_secs(60),
};
/// The name check on the sign-up page.
pub const NAME_CHECK: Limit = Limit {
    name: "names",
    max: 30,
    per: Duration::from_secs(60),
};
/// Everything else.
pub const GENERAL: Limit = Limit {
    name: "general",
    max: 600,
    per: Duration::from_secs(60),
};

impl Limiter {
    pub fn check(&self, who: &str, limit: Limit) -> Result<(), ApiError> {
        let now = Instant::now();
        let mut map = self.windows.lock().expect("limiter lock");
        if map.len() > 10_000 {
            map.retain(|_, (start, _)| now.duration_since(*start) < Duration::from_secs(3600));
        }
        let entry = map.entry((who.to_string(), limit.name)).or_insert((now, 0));
        if now.duration_since(entry.0) >= limit.per {
            *entry = (now, 0);
        }
        entry.1 += 1;
        if entry.1 > limit.max {
            Err(ApiError::TooManyRequests)
        } else {
            Ok(())
        }
    }
}
