//! Day 2 routes: setup, pairing, devices, sync.

use std::net::SocketAddr;

use axum::extract::{ConnectInfo, FromRequestParts, Path, Query, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::security::{client_key, hash_secret, new_secret, secrets_equal, Device, SENSITIVE};
use crate::AppState;

/// Most records accepted in one push.
pub const MAX_PUSH: usize = 500;
/// Most records returned in one pull.
pub const MAX_PULL: i64 = 1000;
/// A pull stops once it holds about this many envelope bytes (always at least one record),
/// so pages of bill photos stay small; `more` tells the client to ask again.
pub const MAX_PULL_BYTES: i64 = 4 * 1024 * 1024;
/// How long a pairing code is valid.
pub const PAIRING_SECONDS: i64 = 300;

/// The caller's address (for rate limits).
pub struct ClientIp(pub String);

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = ApiError;
    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Ok(ClientIp(client_key(
            &parts.headers,
            parts.extensions.get::<ConnectInfo<SocketAddr>>(),
            state.config.trust_proxy,
        )))
    }
}

fn check_name(name: &str) -> Result<String, ApiError> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > 60 {
        return Err(ApiError::BadRequest("name must be 1 to 60 characters"));
    }
    if n.chars().any(char::is_control) {
        return Err(ApiError::BadRequest(
            "name has a character that cannot be kept",
        ));
    }
    Ok(n.to_string())
}

#[derive(Deserialize)]
pub struct NameBody {
    name: String,
}

#[derive(Serialize)]
pub struct NewDevice {
    device_id: Uuid,
    token: String,
}

async fn insert_device(tx: &mut sqlx::PgConnection, name: &str) -> Result<NewDevice, ApiError> {
    let token = new_secret();
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO devices (id, name, token_hash) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(name)
        .bind(hash_secret(&token))
        .execute(&mut *tx)
        .await?;
    Ok(NewDevice {
        device_id: id,
        token,
    })
}

/// First device only, with the setup token from the server's environment, or on a server with
/// many boards with the start code given when this board was made.
pub async fn setup(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    headers: HeaderMap,
    Json(body): Json<NameBody>,
) -> Result<(StatusCode, Json<NewDevice>), ApiError> {
    state.limiter.check(&ip, SENSITIVE)?;
    let given = headers
        .get("x-prfc-setup-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let allowed = match &state.board {
        Some(board) => board.tenants()?.start_code_ok(board.id, given).await?,
        None => {
            let expected = state.config.setup_token.as_deref();
            secrets_equal(given, expected.ok_or(ApiError::Forbidden)?)
        }
    };
    if !allowed {
        return Err(ApiError::Forbidden);
    }
    let name = check_name(&body.name)?;
    let mut tx = state.db()?.begin().await?;
    sqlx::query("LOCK TABLE devices IN EXCLUSIVE MODE")
        .execute(&mut *tx)
        .await?;
    let (count,): (i64,) = sqlx::query_as("SELECT count(*) FROM devices")
        .fetch_one(&mut *tx)
        .await?;
    if count > 0 {
        return Err(ApiError::Conflict(
            "already set up; pair new devices instead",
        ));
    }
    let dev = insert_device(&mut tx, &name).await?;
    tx.commit().await?;
    if let Some(board) = &state.board {
        board.tenants()?.start_code_used(board.id).await?;
    }
    Ok((StatusCode::CREATED, Json(dev)))
}

/// A logged-in device asks for a one-time pairing code (shown in the QR code).
pub async fn pair_start(
    State(state): State<AppState>,
    device: Device,
) -> Result<Json<Value>, ApiError> {
    let code = new_secret();
    sqlx::query(
        "INSERT INTO pairing_codes (code_hash, created_by, expires_at)
         VALUES ($1, $2, now() + make_interval(secs => $3))",
    )
    .bind(hash_secret(&code))
    .bind(device.id)
    .bind(PAIRING_SECONDS as f64)
    .execute(state.db()?)
    .await?;
    Ok(Json(json!({ "code": code, "expires_in": PAIRING_SECONDS })))
}

#[derive(Deserialize)]
pub struct PairBody {
    code: String,
    name: String,
}

/// The new device presents the code. Works once, within 5 minutes.
pub async fn pair_complete(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(body): Json<PairBody>,
) -> Result<(StatusCode, Json<NewDevice>), ApiError> {
    state.limiter.check(&ip, SENSITIVE)?;
    let name = check_name(&body.name)?;
    let mut tx = state.db()?.begin().await?;
    let used = sqlx::query(
        "UPDATE pairing_codes SET used_at = now()
         WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now()",
    )
    .bind(hash_secret(&body.code))
    .execute(&mut *tx)
    .await?;
    if used.rows_affected() != 1 {
        return Err(ApiError::Forbidden);
    }
    let dev = insert_device(&mut tx, &name).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(dev)))
}

type Time = chrono::DateTime<chrono::Utc>;
/// id, name, created_at, revoked_at
type DeviceRow = (Uuid, String, Time, Option<Time>);

pub async fn list_devices(
    State(state): State<AppState>,
    _device: Device,
) -> Result<Json<Value>, ApiError> {
    let rows: Vec<DeviceRow> =
        sqlx::query_as("SELECT id, name, created_at, revoked_at FROM devices ORDER BY created_at")
            .fetch_all(state.db()?)
            .await?;
    let devices: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, created, revoked)| json!({ "id": id, "name": name, "created_at": created, "revoked": revoked.is_some() }))
        .collect();
    Ok(Json(json!({ "devices": devices })))
}

/// Locks a lost or old device out. Its token stops working at once.
pub async fn revoke_device(
    State(state): State<AppState>,
    _device: Device,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    let r =
        sqlx::query("UPDATE devices SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL")
            .bind(id)
            .execute(state.db()?)
            .await?;
    if r.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(Json(json!({ "revoked": id })))
}

#[derive(Deserialize)]
pub struct PushRecord {
    id: Uuid,
    version: i64,
    envelope: String,
}

#[derive(Deserialize)]
pub struct PushBody {
    records: Vec<PushRecord>,
}

/// Stores encrypted records. All-or-nothing on format errors; an id+version
/// already stored is reported as a duplicate and never overwritten.
pub async fn push_records(
    State(state): State<AppState>,
    _device: Device,
    Json(body): Json<PushBody>,
) -> Result<Json<Value>, ApiError> {
    if body.records.len() > MAX_PUSH {
        return Err(ApiError::BadRequest("too many records in one push"));
    }
    let mut decoded = Vec::with_capacity(body.records.len());
    for r in &body.records {
        if r.version < 1 {
            return Err(ApiError::BadRequest("version must be 1 or more"));
        }
        let bytes = STANDARD
            .decode(&r.envelope)
            .map_err(|_| ApiError::BadRequest("envelope is not base64"))?;
        prfc_crypto::check_envelope_format(&bytes)
            .map_err(|_| ApiError::BadRequest("not an encrypted envelope"))?;
        decoded.push((r.id, r.version, bytes));
    }
    let mut tx = state.db()?.begin().await?;
    // One push at a time in this board's database. `seq` is given out before the commit: with two
    // pushes at once, a reader could pass the numbers of the unfinished one and never see them.
    sqlx::query("SELECT pg_advisory_xact_lock(1)")
        .execute(&mut *tx)
        .await?;
    let mut accepted = 0u32;
    let mut duplicates = Vec::new();
    for (id, version, bytes) in decoded {
        let r = sqlx::query(
            "INSERT INTO records (id, version, envelope) VALUES ($1, $2, $3)
             ON CONFLICT (id, version) DO NOTHING",
        )
        .bind(id)
        .bind(version)
        .bind(bytes)
        .execute(&mut *tx)
        .await?;
        if r.rows_affected() == 1 {
            accepted += 1;
        } else {
            duplicates.push(json!({ "id": id, "version": version }));
        }
    }
    tx.commit().await?;
    Ok(Json(
        json!({ "accepted": accepted, "duplicates": duplicates }),
    ))
}

#[derive(Deserialize)]
pub struct PullQuery {
    after: Option<i64>,
    limit: Option<i64>,
}

/// Returns records after a cursor, oldest first.
pub async fn pull_records(
    State(state): State<AppState>,
    _device: Device,
    Query(q): Query<PullQuery>,
) -> Result<Json<Value>, ApiError> {
    let after = q.after.unwrap_or(0).max(0);
    let limit = q.limit.unwrap_or(200).clamp(1, MAX_PULL);
    // Sizes first (octet_length does not unpack stored values), then only the envelopes that fit.
    let sizes: Vec<(i64, i32)> = sqlx::query_as(
        "SELECT seq, octet_length(envelope) FROM records WHERE seq > $1 ORDER BY seq LIMIT $2",
    )
    .bind(after)
    .bind(limit)
    .fetch_all(state.db()?)
    .await?;
    let mut total = 0i64;
    let mut last = after;
    let mut taken = 0usize;
    for (seq, len) in &sizes {
        if taken > 0 && total + i64::from(*len) > MAX_PULL_BYTES {
            break;
        }
        total += i64::from(*len);
        last = *seq;
        taken += 1;
    }
    let more = taken < sizes.len();
    let rows: Vec<(i64, Uuid, i64, Vec<u8>)> = sqlx::query_as(
        "SELECT seq, id, version, envelope FROM records WHERE seq > $1 AND seq <= $2 ORDER BY seq",
    )
    .bind(after)
    .bind(last)
    .fetch_all(state.db()?)
    .await?;
    let next = rows.last().map(|r| r.0).unwrap_or(after);
    let records: Vec<Value> = rows
        .into_iter()
        .map(|(seq, id, version, env)| json!({ "seq": seq, "id": id, "version": version, "envelope": STANDARD.encode(env) }))
        .collect();
    Ok(Json(
        json!({ "records": records, "next": next, "more": more }),
    ))
}
