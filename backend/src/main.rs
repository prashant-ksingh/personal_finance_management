//! PRFC server entry point. Settings from the environment:
//! - PORT (default 8080)
//! - DATABASE_URL (optional; migrations run at start)
//! - PRFC_SETUP_TOKEN (one-time token to create the first device)
//! - PRFC_WEB_ORIGIN (the PRFC website, e.g. https://prfc.example)
//! - PRFC_TRUST_PROXY=1 behind Railway's proxy

use std::net::SocketAddr;

use prfc_server::{app, AppState, Config, MIGRATOR};
use sqlx::postgres::PgPoolOptions;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let db = match std::env::var("DATABASE_URL") {
        Ok(url) => {
            let pool = PgPoolOptions::new()
                .max_connections(5)
                .connect(&url)
                .await?;
            MIGRATOR.run(&pool).await?;
            tracing::info!("database connected, migrations applied");
            Some(pool)
        }
        Err(_) => {
            tracing::warn!("DATABASE_URL not set: running without a database");
            None
        }
    };

    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    let setup_token = env("PRFC_SETUP_TOKEN");
    if setup_token.as_deref().is_some_and(|t| t.len() < 24) {
        return Err("PRFC_SETUP_TOKEN must be at least 24 characters".into());
    }
    let config = Config {
        setup_token,
        web_origin: env("PRFC_WEB_ORIGIN"),
        trust_proxy: env("PRFC_TRUST_PROXY").as_deref() == Some("1"),
    };

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    tracing::info!("listening on port {port}");
    axum::serve(
        listener,
        app(AppState::new(db, config)).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await?;
    Ok(())
}
