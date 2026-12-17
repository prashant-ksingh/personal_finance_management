//! Listening for callers, with time limits: a caller that opens a connection and never finishes
//! its request is dropped (found open for good in the attack run of 2026-12-17).

use std::net::SocketAddr;
use std::time::Duration;

use axum::extract::ConnectInfo;
use axum::http::StatusCode;
use axum::{Extension, Router};
use hyper_util::rt::{TokioIo, TokioTimer};
use hyper_util::server::graceful::GracefulShutdown;
use hyper_util::service::TowerToHyperService;
use tokio::net::TcpListener;
use tower_http::timeout::TimeoutLayer;

#[derive(Clone, Copy)]
pub struct Patience {
    /// Until the first lines of a request are complete; also how long an unused connection stays.
    pub head: Duration,
    /// Until the whole request is received and answered.
    pub request: Duration,
}

pub const PATIENCE: Patience = Patience {
    head: Duration::from_secs(30),
    request: Duration::from_secs(60),
};

pub async fn serve(
    listener: TcpListener,
    app: Router,
    patience: Patience,
    stop: impl std::future::Future<Output = ()>,
) {
    let app = app.layer(TimeoutLayer::with_status_code(
        StatusCode::REQUEST_TIMEOUT,
        patience.request,
    ));
    let mut http = hyper::server::conn::http1::Builder::new();
    http.timer(TokioTimer::new())
        .header_read_timeout(patience.head);
    let open = GracefulShutdown::new();
    tokio::pin!(stop);
    loop {
        let (stream, from): (_, SocketAddr) = tokio::select! {
            _ = &mut stop => break,
            next = listener.accept() => match next {
                Ok(next) => next,
                Err(e) => {
                    // Such as too many open files: wait a little instead of spinning.
                    tracing::warn!("could not accept a connection: {e}");
                    tokio::time::sleep(Duration::from_millis(100)).await;
                    continue;
                }
            },
        };
        let app = app.clone().layer(Extension(ConnectInfo(from)));
        let caller = open.watch(
            http.serve_connection(TokioIo::new(stream), TowerToHyperService::new(app)),
        );
        tokio::spawn(async move {
            // A dropped or broken connection is the caller's business.
            let _ = caller.await;
        });
    }
    let _ = tokio::time::timeout(Duration::from_secs(10), open.shutdown()).await;
}
