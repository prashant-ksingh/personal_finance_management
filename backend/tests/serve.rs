//! The listening part: slow callers, stopping, and one address for the website and the board.

use std::time::Duration;

use axum::extract::ConnectInfo;
use axum::routing::{get, post};
use axum::Router;
use prfc_server::serve::{serve, Patience};
use prfc_server::{app, boards, AppState, Config};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const SHORT: Patience = Patience {
    head: Duration::from_millis(300),
    request: Duration::from_millis(600),
};

async fn start(app: Router) -> (std::net::SocketAddr, tokio::sync::oneshot::Sender<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = listener.local_addr().unwrap();
    let (stop, stopped) = tokio::sync::oneshot::channel();
    tokio::spawn(serve(listener, app, SHORT, async {
        let _ = stopped.await;
    }));
    (at, stop)
}

/// Everything the server sends until it closes the connection; None when it stays open.
async fn talk(at: std::net::SocketAddr, send: &str) -> Option<String> {
    let mut s = TcpStream::connect(at).await.unwrap();
    s.write_all(send.as_bytes()).await.unwrap();
    let mut got = Vec::new();
    tokio::time::timeout(Duration::from_secs(5), s.read_to_end(&mut got))
        .await
        .ok()?
        .ok();
    Some(String::from_utf8_lossy(&got).into_owned())
}

fn echo() -> Router {
    Router::new()
        .route("/", get(|ConnectInfo(a): ConnectInfo<std::net::SocketAddr>| async move { a.ip().to_string() }))
        .route("/", post(|body: String| async move { body }))
}

#[tokio::test]
async fn a_caller_that_never_finishes_is_dropped() {
    let (at, _stop) = start(echo()).await;
    let head = talk(at, "POST / HTTP/1.1\r\nHost: x\r\n").await;
    assert!(head.is_some(), "unfinished first lines stay open");
    let body = talk(
        at,
        "POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 9\r\n\r\nabc",
    )
    .await;
    assert!(body
        .expect("an unfinished body stays open")
        .contains(" 408 "));
    let silent = talk(at, "").await;
    assert!(silent.is_some(), "a silent connection stays open");
}

#[tokio::test]
async fn a_normal_caller_is_answered_and_its_address_is_known() {
    let (at, stop) = start(echo()).await;
    let got = talk(at, "GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
        .await
        .unwrap();
    assert!(
        got.starts_with("HTTP/1.1 200") && got.ends_with("127.0.0.1"),
        "{got}"
    );
    stop.send(()).unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(
        TcpStream::connect(at).await.is_err(),
        "still listening after stop"
    );
}

#[tokio::test]
async fn one_board_serves_the_website_at_its_own_address() {
    let dir = std::env::temp_dir().join(format!("prfc_web_{}", uuid::Uuid::new_v4().simple()));
    std::fs::create_dir_all(dir.join("assets")).unwrap();
    std::fs::write(dir.join("index.html"), "<!doctype html>board").unwrap();
    std::fs::write(dir.join("assets/app.js"), "1").unwrap();
    std::fs::write(dir.join("secret.env"), "never").unwrap();
    let api = app(AppState::new(None, Config::default()));
    let (at, _stop) = start(boards::with_website(api, dir)).await;
    let ask = |path: &str| format!("GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n");
    for (path, status, has) in [
        ("/", 200, "cache-control: no-cache"),
        ("/assets/app.js", 200, "javascript"),
        ("/assets/app.js", 200, "immutable"),
        ("/health", 200, "no-store"),
        ("/secret.env", 404, ""),
        ("/assets/../secret.env", 404, ""),
        ("/records", 401, ""),
    ] {
        let got = talk(at, &ask(path)).await.unwrap();
        assert!(
            got.starts_with(&format!("HTTP/1.1 {status}")),
            "{path}: {got}"
        );
        assert!(got.contains(has), "{path}: {got}");
        assert!(got.contains("x-frame-options: DENY"), "{path}: {got}");
        assert!(!got.contains("never"), "{path}: {got}");
    }
}
