//! PRFC sync server.
//!
//! The server stores encrypted records it cannot read (zero-knowledge,
//! DECISION_LOG 2). It never receives keys or plaintext and never logs
//! request bodies. Devices log in with a bearer token; no cookies are used.

use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, Request, State};
use axum::http::{header, HeaderName, HeaderValue, Method};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{json, Value};
use sqlx::migrate::Migrator;
use sqlx::PgPool;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::set_header::SetResponseHeaderLayer;

pub mod boards;
pub mod error;
pub mod names;
pub mod routes;
pub mod security;
pub mod serve;
pub mod tenants;

use error::ApiError;
use security::{client_key, Limiter, GENERAL};

/// Database migrations, built into the binary.
pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// Largest request body accepted (an encrypted record batch). Raised later if needed.
pub const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

/// Settings from the environment (see main.rs).
#[derive(Clone, Default, Debug)]
pub struct Config {
    /// One-time token for creating the first device (PRFC_SETUP_TOKEN).
    pub setup_token: Option<String>,
    /// The PRFC website allowed to call from a browser (PRFC_WEB_ORIGIN).
    pub web_origin: Option<String>,
    /// Use the X-Real-IP address (written by Railway's proxy).
    pub trust_proxy: bool,
}

#[derive(Clone)]
pub struct AppState {
    pub db: Option<PgPool>,
    pub config: Arc<Config>,
    pub limiter: Arc<Limiter>,
    /// Set when this server holds many boards (tenants.rs); `None` for a single board.
    pub board: Option<tenants::BoardContext>,
}

impl AppState {
    pub fn new(db: Option<PgPool>, config: Config) -> Self {
        AppState {
            db,
            config: Arc::new(config),
            limiter: Arc::new(Limiter::default()),
            board: None,
        }
    }

    pub fn db(&self) -> Result<&PgPool, ApiError> {
        self.db.as_ref().ok_or(ApiError::NoDatabase)
    }
}

/// Sent with every answer.
pub(crate) const SAFETY_HEADERS: [(HeaderName, &str); 4] = [
    (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    (header::CACHE_CONTROL, "no-store"),
    (header::REFERRER_POLICY, "no-referrer"),
    (header::X_FRAME_OPTIONS, "DENY"),
];

/// A server with a single board.
pub fn app(state: AppState) -> Router {
    // Only the PRFC website gets a CORS answer; any other site gets none.
    let cors = state
        .config
        .web_origin
        .as_deref()
        .and_then(|o| HeaderValue::from_str(o).ok())
        .map(|origin| {
            CorsLayer::new()
                .allow_origin(AllowOrigin::predicate(
                    move |req_origin: &HeaderValue, _| *req_origin == origin,
                ))
                .allow_methods([Method::GET, Method::POST])
                .allow_headers([
                    header::AUTHORIZATION,
                    header::CONTENT_TYPE,
                    // The website sends this once, to set up the first device.
                    header::HeaderName::from_static("x-prfc-setup-token"),
                ])
                .max_age(std::time::Duration::from_secs(600))
        });

    let mut router = routes_for(state);
    if let Some(cors) = cors {
        router = router.layer(cors);
    }
    for (name, value) in SAFETY_HEADERS {
        router = router.layer(SetResponseHeaderLayer::overriding(
            name,
            HeaderValue::from_static(value),
        ));
    }
    router
}

/// The routes of one board.
pub(crate) fn routes_for(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/setup", post(routes::setup))
        .route("/pair/start", post(routes::pair_start))
        .route("/pair/complete", post(routes::pair_complete))
        .route("/devices", get(routes::list_devices))
        .route("/devices/{id}/revoke", post(routes::revoke_device))
        .route(
            "/records",
            get(routes::pull_records).post(routes::push_records),
        )
        .route("/board", get(boards::board_info))
        .route("/invites", post(boards::make_invite))
        .layer(middleware::from_fn_with_state(state.clone(), general_limit))
        .with_state(state)
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
}

/// A broad per-address limit on every request.
async fn general_limit(State(state): State<AppState>, req: Request, next: Next) -> Response {
    let who = client_key(
        req.headers(),
        req.extensions().get(),
        state.config.trust_proxy,
    );
    match state.limiter.check(&who, GENERAL) {
        Ok(()) => next.run(req).await,
        Err(e) => e.into_response(),
    }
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
