//! PRFC server entry point. Settings from the environment:
//! - PORT (default 8080)
//! - DATABASE_URL (optional; migrations run at start)
//! - PRFC_SETUP_TOKEN (one-time token to create the first device)
//! - PRFC_WEB_ORIGIN (the PRFC website, e.g. https://prfc.example)
//! - PRFC_TRUST_PROXY=1 behind Railway's proxy (reads X-Real-IP)
//! - PRFC_WEB_DIR (optional: the built website, served at the same address)
//!
//! Many boards, one database each (instead of DATABASE_URL and PRFC_WEB_ORIGIN):
//! - PRFC_ROOT_DOMAIN turns it on, e.g. prfc.in: boards live at <name>.prfc.in
//! - PRFC_CONTROL_DATABASE_URL (the list of boards; its login must be able to make databases)
//! - PRFC_WEB_DIR (served on every address)
//! - PRFC_MAX_OPEN_BOARDS (default 30; each uses up to 2 database connections)
//!
//! One time, to move the single board used so far into a database of its own:
//! `prfc-server move-board <name>` with PRFC_MOVE_FROM set to the old database (only read).

use std::path::PathBuf;

use prfc_server::tenants::{move_board, Settings, Tenants};
use prfc_server::{app, boards, AppState, Config, MIGRATOR};
use sqlx::postgres::PgPoolOptions;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(root) = env("PRFC_ROOT_DOMAIN") {
        let tenants = Tenants::start(many_boards(&root, env)?).await?;
        return match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
            [] => {
                tracing::info!("serving many boards under {root}");
                serve(boards::app(tenants)).await
            }
            ["move-board", name] => {
                let from = env("PRFC_MOVE_FROM").ok_or("PRFC_MOVE_FROM is not set")?;
                let moved = move_board(&tenants, from.parse()?, name).await?;
                println!(
                    "{} records and {} devices moved to {name}.{root}, checked against the original",
                    moved.records, moved.devices
                );
                Ok(())
            }
            _ => Err("use: prfc-server, or prfc-server move-board <name>".into()),
        };
    }
    if !args.is_empty() {
        return Err("move-board needs PRFC_ROOT_DOMAIN".into());
    }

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

    let config = Config {
        setup_token: setup_token(env)?,
        web_origin: env("PRFC_WEB_ORIGIN"),
        trust_proxy: env("PRFC_TRUST_PROXY").as_deref() == Some("1"),
    };

    let mut site = app(AppState::new(db, config));
    if let Some(dir) = web_dir(env)? {
        site = boards::with_website(site, dir);
    }
    serve(site).await
}

/// The built website (web/dist).
fn web_dir(env: impl Fn(&str) -> Option<String>) -> Result<Option<PathBuf>, &'static str> {
    let dir = env("PRFC_WEB_DIR").map(PathBuf::from);
    if dir
        .as_ref()
        .is_some_and(|d| !d.join("index.html").is_file())
    {
        return Err("PRFC_WEB_DIR has no index.html; build the website first");
    }
    Ok(dir)
}

fn setup_token(env: impl Fn(&str) -> Option<String>) -> Result<Option<String>, &'static str> {
    let token = env("PRFC_SETUP_TOKEN");
    if token.as_deref().is_some_and(|t| t.len() < 24) {
        return Err("PRFC_SETUP_TOKEN must be at least 24 characters");
    }
    Ok(token)
}

fn many_boards(
    root: &str,
    env: impl Fn(&str) -> Option<String> + Copy,
) -> Result<Settings, Box<dyn std::error::Error + Send + Sync>> {
    let label =
        |l: &str| !l.is_empty() && l.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if !root.split('.').all(label) {
        return Err("PRFC_ROOT_DOMAIN must be a plain domain such as prfc.in".into());
    }
    let control = env("PRFC_CONTROL_DATABASE_URL").ok_or("PRFC_CONTROL_DATABASE_URL is not set")?;
    let mut settings = Settings::new(root, control.parse()?);
    settings.setup_token = setup_token(env)?;
    settings.trust_proxy = env("PRFC_TRUST_PROXY").as_deref() == Some("1");
    settings.web_dir = web_dir(env)?;
    if let Some(n) = env("PRFC_MAX_OPEN_BOARDS") {
        settings.max_open = n.parse()?;
    }
    Ok(settings)
}

async fn serve(app: axum::Router) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    tracing::info!("listening on port {port}");
    prfc_server::serve::serve(listener, app, prfc_server::serve::PATIENCE, stopped()).await;
    Ok(())
}

/// Ctrl+C here, or the stop signal Railway sends before it replaces a version.
async fn stopped() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = term.recv() => {}
                _ = tokio::signal::ctrl_c() => {}
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}
