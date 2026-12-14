//! Day 1 HTTP behaviour of the server skeleton (no database). Written before the code.

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use prfc_server::{app, AppState};
use tower::ServiceExt;

async fn get(path: &str) -> axum::response::Response {
    app(AppState::new(None, Default::default()))
        .oneshot(Request::builder().uri(path).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

#[tokio::test]
async fn health_answers_ok_and_says_when_no_database_is_configured() {
    let res = get("/health").await;
    assert_eq!(res.status(), StatusCode::OK);
    let body: serde_json::Value =
        serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(body["status"], "ok");
    assert_eq!(body["db"], "not_configured");
}

#[tokio::test]
async fn unknown_routes_are_404() {
    assert_eq!(get("/admin").await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn every_response_carries_the_safety_headers() {
    for path in ["/health", "/nope"] {
        let res = get(path).await;
        let h = res.headers();
        assert_eq!(h["x-content-type-options"], "nosniff", "{path}");
        assert_eq!(h["cache-control"], "no-store", "{path}");
        assert_eq!(h["referrer-policy"], "no-referrer", "{path}");
        assert_eq!(h["x-frame-options"], "DENY", "{path}");
    }
}
