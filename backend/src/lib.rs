//! PRFC sync server (Day 1 skeleton).
//!
//! The server stores encrypted records it cannot read (zero-knowledge,
//! DECISION_LOG 2). It never receives keys or plaintext and never logs
//! request bodies.

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{header, HeaderName, HeaderValue};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{json, Value};
use sqlx::migrate::Migrator;
use sqlx::PgPool;
use tower_http::set_header::SetResponseHeaderLayer;

/// Database migrations, built into the binary.
pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// Largest request body accepted (an encrypted record batch). Raised later if needed.
pub const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone)]
pub struct AppState {
    pub db: Option<PgPool>,
}

pub fn app(state: AppState) -> Router {
    let headers: [(HeaderName, &'static str); 4] = [
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::CACHE_CONTROL, "no-store"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::X_FRAME_OPTIONS, "DENY"),
    ];
    let mut router = Router::new()
        .route("/health", get(health))
        .with_state(state)
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES));
    for (name, value) in headers {
        router = router.layer(SetResponseHeaderLayer::overriding(
            name,
            HeaderValue::from_static(value),
        ));
    }
    router
}

async fn health(State(state): State<AppState>) -> Json<Value> {
    let db = match &state.db {
        None => "not_configured",
        Some(pool) => match sqlx::query("SELECT 1").execute(pool).await {
            Ok(_) => "ok",
            Err(_) => "error",
        },
    };
    Json(json!({ "status": "ok", "db": db }))
}
