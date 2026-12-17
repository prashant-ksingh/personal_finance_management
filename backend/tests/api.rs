//! Day 2 API: device setup, pairing, sync, revoke, rate limits, CORS.
//! Each test gets its own fresh database in the disposable Postgres given by
//! TEST_DATABASE_URL; without it the test prints SKIPPED (= NOT RUN).

use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use prfc_server::{app, AppState, Config, MIGRATOR};
use serde_json::{json, Value};
use sqlx::{Connection, PgConnection, PgPool};
use tower::ServiceExt;

const SETUP: &str = "test-setup-token-0123456789";
const ORIGIN: &str = "https://prfc.example";

async fn fresh_state() -> Option<AppState> {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("SKIPPED: TEST_DATABASE_URL not set");
        return None;
    };
    let name = format!("prfc_t_{}", uuid::Uuid::new_v4().simple());
    let mut admin = PgConnection::connect(&url).await.unwrap();
    sqlx::query(&format!("CREATE DATABASE {name}"))
        .execute(&mut admin)
        .await
        .unwrap();
    let base = url.rsplit_once('/').unwrap().0;
    let pool = PgPool::connect(&format!("{base}/{name}")).await.unwrap();
    MIGRATOR.run(&pool).await.unwrap();
    Some(AppState::new(
        Some(pool),
        Config {
            setup_token: Some(SETUP.into()),
            web_origin: Some(ORIGIN.into()),
            trust_proxy: true,
        },
    ))
}

async fn call(
    state: &AppState,
    method: Method,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
    ip: &str,
) -> (StatusCode, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(path)
        .header("x-real-ip", ip);
    if let Some(t) = token {
        req = req.header("authorization", format!("Bearer {t}"));
    }
    if path == "/setup" {
        req = req.header("x-prfc-setup-token", SETUP);
    }
    let req = match body {
        Some(b) => req
            .header("content-type", "application/json")
            .body(Body::from(b.to_string()))
            .unwrap(),
        None => req.body(Body::empty()).unwrap(),
    };
    let res = app(state.clone()).oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn first_device(s: &AppState) -> String {
    let (st, body) = call(
        s,
        Method::POST,
        "/setup",
        None,
        Some(json!({"name": "laptop"})),
        "10.0.0.1",
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{body}");
    body["token"].as_str().unwrap().to_string()
}

fn env_b64(byte: u8) -> String {
    use base64::Engine;
    let mut e = vec![1u8];
    e.extend_from_slice(&[byte; 40]);
    base64::engine::general_purpose::STANDARD.encode(e)
}

// ---------------------------------------------------------------- setup

#[tokio::test]
async fn setup_creates_the_first_device_once_only() {
    let Some(s) = fresh_state().await else { return };
    first_device(&s).await;
    let (st, _) = call(
        &s,
        Method::POST,
        "/setup",
        None,
        Some(json!({"name": "again"})),
        "10.0.0.1",
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);
}

#[tokio::test]
async fn setup_with_a_wrong_token_is_refused() {
    let Some(s) = fresh_state().await else { return };
    let req = Request::builder()
        .method(Method::POST)
        .uri("/setup")
        .header("x-prfc-setup-token", "wrong")
        .header("content-type", "application/json")
        .body(Body::from(r#"{"name":"x"}"#))
        .unwrap();
    assert_eq!(
        app(s).oneshot(req).await.unwrap().status(),
        StatusCode::FORBIDDEN
    );
}

// ---------------------------------------------------------------- auth

#[tokio::test]
async fn records_need_a_valid_device_token() {
    let Some(s) = fresh_state().await else { return };
    first_device(&s).await;
    assert_eq!(
        call(&s, Method::GET, "/records", None, None, "10.0.0.2")
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        call(
            &s,
            Method::GET,
            "/records",
            Some("forged"),
            None,
            "10.0.0.2"
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn a_cookie_is_never_accepted_as_login() {
    // No cookies are used at all, so a forged cross-site request has nothing to ride on.
    let Some(s) = fresh_state().await else { return };
    let token = first_device(&s).await;
    let req = Request::builder()
        .uri("/records")
        .header("cookie", format!("token={token}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        app(s).oneshot(req).await.unwrap().status(),
        StatusCode::UNAUTHORIZED
    );
}

// ---------------------------------------------------------------- sync

#[tokio::test]
async fn pushed_records_come_back_in_order_with_a_cursor() {
    let Some(s) = fresh_state().await else { return };
    let t = first_device(&s).await;
    let (a, b) = (uuid::Uuid::new_v4(), uuid::Uuid::new_v4());
    let push = json!({"records": [
        {"id": a, "version": 1, "envelope": env_b64(1)},
        {"id": b, "version": 1, "envelope": env_b64(2)},
        {"id": a, "version": 2, "envelope": env_b64(3)},
    ]});
    let (st, body) = call(
        &s,
        Method::POST,
        "/records",
        Some(&t),
        Some(push),
        "10.0.0.3",
    )
    .await;
    assert_eq!(st, StatusCode::OK, "{body}");
    assert_eq!(body["accepted"], 3);

    let (st, page) = call(
        &s,
        Method::GET,
        "/records?after=0&limit=2",
        Some(&t),
        None,
        "10.0.0.3",
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let recs = page["records"].as_array().unwrap();
    assert_eq!(recs.len(), 2);
    assert_eq!(recs[0]["envelope"], env_b64(1));
    let next = page["next"].as_i64().unwrap();
    let (_, page2) = call(
        &s,
        Method::GET,
        &format!("/records?after={next}"),
        Some(&t),
        None,
        "10.0.0.3",
    )
    .await;
    let recs2 = page2["records"].as_array().unwrap();
    assert_eq!(recs2.len(), 1);
    assert_eq!(recs2[0]["version"], 2);
}

/// Found by the attack run of 2026-12-17: the cursor passed records of a push that was not finished
/// yet, and the device never asked for them again.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_device_that_reads_while_others_save_misses_nothing() {
    let Some(s) = fresh_state().await else { return };
    let t = first_device(&s).await;
    let mut sent = std::collections::HashSet::new();
    let mut saving = tokio::task::JoinSet::new();
    for device in 0..6u8 {
        let batches: Vec<Vec<uuid::Uuid>> = (0..6)
            .map(|i| {
                let size = if (i + device) % 2 == 0 { 250 } else { 1 };
                (0..size).map(|_| uuid::Uuid::new_v4()).collect()
            })
            .collect();
        sent.extend(batches.iter().flatten().copied());
        let (s, t) = (s.clone(), t.clone());
        saving.spawn(async move {
            for ids in batches {
                let records: Vec<Value> = ids
                    .iter()
                    .map(|id| json!({"id": id, "version": 1, "envelope": env_b64(device)}))
                    .collect();
                let body = Some(json!({ "records": records }));
                let ip = format!("10.0.1.{device}");
                let (st, _) = call(&s, Method::POST, "/records", Some(&t), body, &ip).await;
                assert_eq!(st, StatusCode::OK);
            }
        });
    }
    let (mut cursor, mut seen, mut reads) = (0, std::collections::HashSet::new(), 0);
    loop {
        // Asked before reading, so one whole round follows the last save.
        let finished = saving.is_empty();
        let path = format!("/records?after={cursor}&limit=1000");
        let ip = format!("10.1.{}.{}", reads / 250, reads % 250);
        reads += 1;
        let (st, page) = call(&s, Method::GET, &path, Some(&t), None, &ip).await;
        assert_eq!(st, StatusCode::OK);
        for r in page["records"].as_array().unwrap() {
            seen.insert(r["id"].as_str().unwrap().parse::<uuid::Uuid>().unwrap());
        }
        let next = page["next"].as_i64().unwrap();
        if finished && next == cursor {
            break;
        }
        cursor = next;
        while let Some(done) = saving.try_join_next() {
            done.unwrap();
        }
    }
    assert_eq!(sent.difference(&seen).count(), 0, "records never arrived");
}

#[tokio::test]
async fn a_made_up_forwarded_address_does_not_get_round_the_guess_limit() {
    let Some(s) = fresh_state().await else { return };
    let mut last = StatusCode::OK;
    for i in 0..11 {
        let req = Request::post("/pair/complete")
            .header("x-real-ip", "10.0.0.8")
            .header("x-forwarded-for", format!("203.0.113.{i}"))
            .header("content-type", "application/json")
            .body(Body::from(r#"{"code":"guess","name":"x"}"#))
            .unwrap();
        last = app(s.clone()).oneshot(req).await.unwrap().status();
    }
    assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn a_name_with_a_zero_byte_is_refused_in_words() {
    let Some(s) = fresh_state().await else { return };
    let body = Some(json!({"name": "lap\u{0}top"}));
    let (st, _) = call(&s, Method::POST, "/setup", None, body, "10.0.0.9").await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn large_records_come_back_in_pages_capped_by_size() {
    use base64::Engine;
    let Some(s) = fresh_state().await else { return };
    let t = first_device(&s).await;
    // Six records of 1 MiB each (bill photos are split into pieces far smaller than this).
    let mut env = vec![1u8];
    env.extend(std::iter::repeat_n(7u8, 1024 * 1024));
    let b64 = base64::engine::general_purpose::STANDARD.encode(&env);
    for _ in 0..6 {
        let push =
            json!({"records": [{"id": uuid::Uuid::new_v4(), "version": 1, "envelope": b64}]});
        let (st, body) = call(
            &s,
            Method::POST,
            "/records",
            Some(&t),
            Some(push),
            "10.0.0.9",
        )
        .await;
        assert_eq!(st, StatusCode::OK, "{body}");
    }
    let (st, page) = call(
        &s,
        Method::GET,
        "/records?after=0&limit=1000",
        Some(&t),
        None,
        "10.0.0.9",
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let n = page["records"].as_array().unwrap().len();
    assert!(
        (1..6).contains(&n),
        "a page stops near {} bytes, got {n} records",
        prfc_server::routes::MAX_PULL_BYTES
    );
    assert_eq!(page["more"], true);
    let next = page["next"].as_i64().unwrap();
    let (_, page2) = call(
        &s,
        Method::GET,
        &format!("/records?after={next}&limit=1000"),
        Some(&t),
        None,
        "10.0.0.9",
    )
    .await;
    assert_eq!(page2["records"].as_array().unwrap().len(), 6 - n);
    assert_eq!(page2["more"], false);
}

#[tokio::test]
async fn pushing_the_same_record_twice_is_reported_not_overwritten() {
    let Some(s) = fresh_state().await else { return };
    let t = first_device(&s).await;
    let id = uuid::Uuid::new_v4();
    let one = |b| json!({"records": [{"id": id, "version": 1, "envelope": env_b64(b)}]});
    call(
        &s,
        Method::POST,
        "/records",
        Some(&t),
        Some(one(1)),
        "10.0.0.4",
    )
    .await;
    let (st, body) = call(
        &s,
        Method::POST,
        "/records",
        Some(&t),
        Some(one(9)),
        "10.0.0.4",
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(body["accepted"], 0);
    assert_eq!(body["duplicates"].as_array().unwrap().len(), 1);
    let (_, page) = call(&s, Method::GET, "/records", Some(&t), None, "10.0.0.4").await;
    assert_eq!(
        page["records"][0]["envelope"],
        env_b64(1),
        "first copy kept"
    );
}

#[tokio::test]
async fn plaintext_is_refused_and_nothing_from_that_batch_is_stored() {
    use base64::Engine;
    let Some(s) = fresh_state().await else { return };
    let t = first_device(&s).await;
    let plain = base64::engine::general_purpose::STANDARD.encode(b"bylaw 4: plain text leaking");
    let push = json!({"records": [
        {"id": uuid::Uuid::new_v4(), "version": 1, "envelope": env_b64(1)},
        {"id": uuid::Uuid::new_v4(), "version": 1, "envelope": plain},
    ]});
    let (st, _) = call(
        &s,
        Method::POST,
        "/records",
        Some(&t),
        Some(push),
        "10.0.0.5",
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (_, page) = call(&s, Method::GET, "/records", Some(&t), None, "10.0.0.5").await;
    assert_eq!(page["records"].as_array().unwrap().len(), 0);
}

// ---------------------------------------------------------------- pairing and revoke

#[tokio::test]
async fn a_phone_pairs_with_a_one_time_code() {
    let Some(s) = fresh_state().await else { return };
    let laptop = first_device(&s).await;
    let (st, start) = call(
        &s,
        Method::POST,
        "/pair/start",
        Some(&laptop),
        None,
        "10.0.0.6",
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let code = start["code"].as_str().unwrap().to_string();
    let (st, phone) = call(
        &s,
        Method::POST,
        "/pair/complete",
        None,
        Some(json!({"code": code, "name": "realme"})),
        "10.0.0.7",
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let phone_token = phone["token"].as_str().unwrap();
    assert_eq!(
        call(
            &s,
            Method::GET,
            "/records",
            Some(phone_token),
            None,
            "10.0.0.7"
        )
        .await
        .0,
        StatusCode::OK
    );
    // The code works once only.
    let (st, _) = call(
        &s,
        Method::POST,
        "/pair/complete",
        None,
        Some(json!({"code": code, "name": "thief"})),
        "10.0.0.8",
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn pairing_needs_a_logged_in_device_to_start() {
    let Some(s) = fresh_state().await else { return };
    first_device(&s).await;
    assert_eq!(
        call(&s, Method::POST, "/pair/start", None, None, "10.0.0.9")
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn a_revoked_device_is_locked_out() {
    let Some(s) = fresh_state().await else { return };
    let laptop = first_device(&s).await;
    let (_, start) = call(
        &s,
        Method::POST,
        "/pair/start",
        Some(&laptop),
        None,
        "10.0.1.1",
    )
    .await;
    let (_, phone) = call(
        &s,
        Method::POST,
        "/pair/complete",
        None,
        Some(json!({"code": start["code"], "name": "lost phone"})),
        "10.0.1.2",
    )
    .await;
    let phone_id = phone["device_id"].as_str().unwrap();
    let (st, _) = call(
        &s,
        Method::POST,
        &format!("/devices/{phone_id}/revoke"),
        Some(&laptop),
        None,
        "10.0.1.1",
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let phone_token = phone["token"].as_str().unwrap();
    assert_eq!(
        call(
            &s,
            Method::GET,
            "/records",
            Some(phone_token),
            None,
            "10.0.1.2"
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
    let (_, list) = call(&s, Method::GET, "/devices", Some(&laptop), None, "10.0.1.1").await;
    assert_eq!(list["devices"].as_array().unwrap().len(), 2);
}

// ---------------------------------------------------------------- abuse limits

#[tokio::test]
async fn guessing_pairing_codes_is_rate_limited() {
    let Some(s) = fresh_state().await else { return };
    first_device(&s).await;
    let mut last = StatusCode::OK;
    for i in 0..12 {
        last = call(
            &s,
            Method::POST,
            "/pair/complete",
            None,
            Some(json!({"code": format!("guess{i}"), "name": "x"})),
            "10.9.9.9",
        )
        .await
        .0;
    }
    assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
    // Another address is not blocked by that.
    let (st, _) = call(
        &s,
        Method::POST,
        "/pair/complete",
        None,
        Some(json!({"code": "guess", "name": "x"})),
        "10.8.8.8",
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn only_the_prfc_website_may_call_from_a_browser() {
    let Some(s) = fresh_state().await else { return };
    let preflight = |origin: &str| {
        Request::builder()
            .method(Method::OPTIONS)
            .uri("/records")
            .header("origin", origin)
            .header("access-control-request-method", "GET")
            .header("access-control-request-headers", "authorization")
            .body(Body::empty())
            .unwrap()
    };
    let ok = app(s.clone()).oneshot(preflight(ORIGIN)).await.unwrap();
    assert_eq!(
        ok.headers().get("access-control-allow-origin").unwrap(),
        ORIGIN
    );
    let evil = app(s)
        .oneshot(preflight("https://evil.example"))
        .await
        .unwrap();
    assert!(evil.headers().get("access-control-allow-origin").is_none());
}

#[tokio::test]
async fn the_website_may_send_the_setup_token_for_the_first_device() {
    let Some(s) = fresh_state().await else { return };
    let preflight = Request::builder()
        .method(Method::OPTIONS)
        .uri("/setup")
        .header("origin", ORIGIN)
        .header("access-control-request-method", "POST")
        .header(
            "access-control-request-headers",
            "content-type,x-prfc-setup-token",
        )
        .body(Body::empty())
        .unwrap();
    let res = app(s).oneshot(preflight).await.unwrap();
    let allowed = res
        .headers()
        .get("access-control-allow-headers")
        .map(|v| v.to_str().unwrap().to_ascii_lowercase())
        .unwrap_or_default();
    assert!(allowed.contains("x-prfc-setup-token"), "allowed: {allowed}");
    assert!(allowed.contains("content-type"), "allowed: {allowed}");
}
