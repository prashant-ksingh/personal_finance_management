//! One database per board (W1): finding the board by its address, names, invites, making a
//! board, isolation between boards, the pool cap. Real router, real Postgres: each test gets its
//! own control database in the disposable server given by TEST_DATABASE_URL; without it the test
//! prints SKIPPED (= NOT RUN).

use std::future::Future;
use std::sync::Arc;
use std::task::Poll;
use std::time::Duration;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use axum::response::Response;
use axum::Router;
use http_body_util::BodyExt;
use prfc_server::tenants::{move_board, Settings, Tenants};
use prfc_server::{boards, names, security};
use serde_json::{json, Value};
use sqlx::postgres::PgConnectOptions;
use sqlx::{Connection, PgConnection, PgPool};
use tower::ServiceExt;
use uuid::Uuid;

const SETUP: &str = "test-setup-token-0123456789";
const ROOT: &str = "prfc.test";

struct Site {
    tenants: Arc<Tenants>,
    app: Router,
    control: PgPool,
}

async fn settings() -> Option<Settings> {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("SKIPPED: TEST_DATABASE_URL not set");
        return None;
    };
    let server: PgConnectOptions = url.parse().unwrap();
    let name = format!("w1_control_{}", Uuid::new_v4().simple());
    let mut admin = PgConnection::connect_with(&server).await.unwrap();
    sqlx::query(&format!("CREATE DATABASE {name}"))
        .execute(&mut admin)
        .await
        .unwrap();
    admin.close().await.unwrap();
    let mut s = Settings::new(ROOT, server.database(&name));
    s.setup_token = Some(SETUP.into());
    s.trust_proxy = true;
    s.db_prefix = "w1_t_".into();
    s.max_open = 4;
    Some(s)
}

async fn site_with(s: Settings) -> Site {
    let control = PgPool::connect_with(s.control.clone()).await.unwrap();
    let tenants = Tenants::start(s).await.unwrap();
    Site {
        app: boards::app(tenants.clone()),
        tenants,
        control,
    }
}

async fn site() -> Option<Site> {
    Some(site_with(settings().await?).await)
}

/// One request. Each call comes from its own address unless `ip` is given, so the rate limits
/// only act in the tests about them.
struct Call {
    host: String,
    method: Method,
    path: String,
    token: Option<String>,
    setup: Option<String>,
    body: Option<Value>,
    ip: String,
}

fn get(host: &str, path: &str) -> Call {
    Call {
        host: host.into(),
        method: Method::GET,
        path: path.into(),
        token: None,
        setup: None,
        body: None,
        ip: std::net::Ipv6Addr::from(*Uuid::new_v4().as_bytes()).to_string(),
    }
}

fn post(host: &str, path: &str, body: Value) -> Call {
    Call {
        method: Method::POST,
        body: Some(body),
        ..get(host, path)
    }
}

impl Call {
    fn token(mut self, t: &str) -> Self {
        self.token = Some(t.into());
        self
    }
    fn setup(mut self, t: &str) -> Self {
        self.setup = Some(t.into());
        self
    }
    fn ip(mut self, ip: &str) -> Self {
        self.ip = ip.into();
        self
    }
    async fn raw(self, app: &Router) -> Response {
        let mut req = Request::builder()
            .method(self.method)
            .uri(self.path)
            .header("host", self.host)
            .header("x-real-ip", self.ip);
        if let Some(t) = self.token {
            req = req.header("authorization", format!("Bearer {t}"));
        }
        if let Some(t) = self.setup {
            req = req.header("x-prfc-setup-token", t);
        }
        let req = match self.body {
            Some(b) => req
                .header("content-type", "application/json")
                .body(Body::from(b.to_string())),
            None => req.body(Body::empty()),
        };
        app.clone().oneshot(req.unwrap()).await.unwrap()
    }
    async fn send(self, app: &Router) -> (StatusCode, Value) {
        let res = self.raw(app).await;
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }
    async fn status(self, app: &Router) -> StatusCode {
        self.send(app).await.0
    }
}

fn host(name: &str) -> String {
    format!("{name}.{ROOT}")
}

fn text(v: &Value, key: &str) -> String {
    v[key]
        .as_str()
        .unwrap_or_else(|| panic!("no {key} in {v}"))
        .to_string()
}

/// Registers the first device of a freshly made board with its start code.
async fn start(s: &Site, name: &str, code: &str) -> String {
    let (st, b) = post(&host(name), "/setup", json!({"name": "laptop"}))
        .setup(code)
        .send(&s.app)
        .await;
    assert_eq!(st, StatusCode::CREATED, "{b}");
    text(&b, "token")
}

/// The owner's first board, made with the server's setup token. Returns its device token.
async fn first_board(s: &Site, name: &str) -> String {
    let (st, b) = post(ROOT, "/boards", json!({"name": name}))
        .setup(SETUP)
        .send(&s.app)
        .await;
    assert_eq!(st, StatusCode::CREATED, "{b}");
    start(s, name, &text(&b, "start")).await
}

async fn invite(s: &Site, board: &str, token: &str) -> String {
    let (st, b) = post(&host(board), "/invites", json!({}))
        .token(token)
        .send(&s.app)
        .await;
    assert_eq!(st, StatusCode::CREATED, "{b}");
    text(&b, "code")
}

async fn create(s: &Site, invite: &str, name: &str) -> (StatusCode, Value) {
    post(ROOT, "/boards", json!({"invite": invite, "name": name}))
        .send(&s.app)
        .await
}

async fn invited_board(s: &Site, owner: &str, owner_token: &str, name: &str) -> String {
    let code = invite(s, owner, owner_token).await;
    let (st, b) = create(s, &code, name).await;
    assert_eq!(st, StatusCode::CREATED, "{b}");
    start(s, name, &text(&b, "start")).await
}

fn one_record(byte: u8) -> Value {
    use base64::Engine;
    let mut e = vec![1u8];
    e.extend_from_slice(&[byte; 40]);
    let envelope = base64::engine::general_purpose::STANDARD.encode(e);
    json!({"records": [{"id": Uuid::new_v4(), "version": 1, "envelope": envelope}]})
}

async fn run(pool: &PgPool, sql: &str) {
    sqlx::query(sql).execute(pool).await.unwrap();
}

async fn count(pool: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

async fn databases_like(s: &Site, start: &str) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM pg_database WHERE starts_with(datname, $1)")
        .bind(start)
        .fetch_one(&s.control)
        .await
        .unwrap()
}

/// Runs the futures at the same time (no extra crate for one helper).
async fn together<F: Future>(list: Vec<F>) -> Vec<F::Output> {
    let mut list: Vec<_> = list.into_iter().map(Box::pin).collect();
    let mut out: Vec<Option<F::Output>> = list.iter().map(|_| None).collect();
    std::future::poll_fn(|cx| {
        for (f, o) in list.iter_mut().zip(out.iter_mut()) {
            if o.is_none() {
                if let Poll::Ready(v) = f.as_mut().poll(cx) {
                    *o = Some(v);
                }
            }
        }
        if out.iter().all(Option::is_some) {
            Poll::Ready(())
        } else {
            Poll::Pending
        }
    })
    .await;
    out.into_iter().map(Option::unwrap).collect()
}

// ---------------------------------------------------------------- isolation

#[tokio::test]
async fn a_device_of_one_board_is_refused_everywhere_on_another() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let b = invited_board(&s, "anna", &a, "bala").await;
    let (ha, hb) = (host("anna"), host("bala"));
    let pushed = post(&ha, "/records", one_record(7)).token(&a);
    assert_eq!(pushed.status(&s.app).await, StatusCode::OK);
    let (_, devices) = get(&hb, "/devices").token(&b).send(&s.app).await;
    let revoke = format!("/devices/{}/revoke", text(&devices["devices"][0], "id"));

    for token in [Some(a.as_str()), None, Some("forged")] {
        for call in [
            get(&hb, "/records"),
            post(&hb, "/records", one_record(9)),
            post(&hb, "/pair/start", json!({})),
            get(&hb, "/devices"),
            post(&hb, &revoke, json!({})),
            get(&hb, "/board"),
            post(&hb, "/invites", json!({})),
        ] {
            let path = call.path.clone();
            let call = match token {
                Some(t) => call.token(t),
                None => call,
            };
            let st = call.status(&s.app).await;
            assert_eq!(st, StatusCode::UNAUTHORIZED, "{path} with {token:?}");
        }
    }
    // B's own device still works, and sees nothing of A.
    let (st, page) = get(&hb, "/records").token(&b).send(&s.app).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(page["records"].as_array().unwrap().len(), 0);
    let (_, page) = get(&ha, "/records").token(&a).send(&s.app).await;
    assert_eq!(page["records"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn a_pairing_code_of_one_board_does_not_work_on_another() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    invited_board(&s, "anna", &a, "bala").await;
    let (_, p) = post(&host("anna"), "/pair/start", json!({}))
        .token(&a)
        .send(&s.app)
        .await;
    let body = json!({"code": p["code"], "name": "phone"});
    let wrong = post(&host("bala"), "/pair/complete", body.clone());
    assert_eq!(wrong.status(&s.app).await, StatusCode::FORBIDDEN);
    let right = post(&host("anna"), "/pair/complete", body);
    assert_eq!(right.status(&s.app).await, StatusCode::CREATED);
}

#[tokio::test]
async fn each_board_has_a_database_of_its_own_not_named_after_the_person() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    invited_board(&s, "anna", &a, "bala").await;
    let dbs: Vec<(Uuid, String)> = sqlx::query_as("SELECT id, db_name FROM tenants")
        .fetch_all(&s.control)
        .await
        .unwrap();
    assert_eq!(dbs.len(), 2);
    for (id, db) in dbs {
        assert_eq!(db, format!("w1_t_{}", id.simple()));
        assert_eq!(databases_like(&s, &db).await, 1);
    }
}

// ---------------------------------------------------------------- finding the board

#[tokio::test]
async fn unknown_inactive_and_impossible_addresses_get_the_same_answer() {
    let Some(s) = site().await else { return };
    first_board(&s, "anna").await;
    run(&s.control, "UPDATE tenants SET status = 'suspended'").await;
    s.tenants.forget("anna");
    let mut answers = Vec::new();
    for h in [
        "anna.prfc.test",
        "nobody.prfc.test",
        "a.b.prfc.test",
        "admin.prfc.test",
        "anna.evil.test",
        "evilprfc.test",
        "'; drop table x.prfc.test",
        "",
    ] {
        for path in ["/records", "/", "/board"] {
            let res = get(h, path).token("x").raw(&s.app).await;
            let status = res.status();
            let headers = res.headers().clone();
            let body = res.into_body().collect().await.unwrap().to_bytes();
            assert_eq!(status, StatusCode::NOT_FOUND, "{h}{path}");
            answers.push((h, path, headers, body));
        }
    }
    for (h, path, headers, body) in &answers {
        assert_eq!(
            (headers, body),
            (&answers[0].2, &answers[0].3),
            "{h}{path} differs from {}{}",
            answers[0].0,
            answers[0].1
        );
    }
}

#[tokio::test]
async fn the_board_is_found_whatever_the_case_port_or_final_dot() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    for h in [
        "anna.prfc.test",
        "ANNA.PRFC.TEST",
        "anna.prfc.test:8199",
        "anna.prfc.test.",
    ] {
        let st = get(h, "/records").token(&a).status(&s.app).await;
        assert_eq!(st, StatusCode::OK, "{h}");
    }
}

#[tokio::test]
async fn a_forwarded_host_header_does_not_choose_the_board() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let req = Request::builder()
        .uri("/records")
        .header("host", "nobody.prfc.test")
        .header("x-forwarded-host", "anna.prfc.test")
        .header("authorization", format!("Bearer {a}"))
        .body(Body::empty())
        .unwrap();
    let res = s.app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_root_address_serves_no_board_and_boards_serve_no_sign_up() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    for h in [ROOT, "www.prfc.test"] {
        for path in ["/records", "/devices", "/board"] {
            let st = get(h, path).token(&a).status(&s.app).await;
            assert_eq!(st, StatusCode::NOT_FOUND, "{h}{path}");
        }
        let st = get(h, "/names/check?name=zoe").status(&s.app).await;
        assert_eq!(st, StatusCode::OK);
    }
    let h = host("anna");
    let st = get(&h, "/names/check?name=zoe").status(&s.app).await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    let sign_up = post(&h, "/boards", json!({"name": "zoe"})).setup(SETUP);
    assert_eq!(sign_up.status(&s.app).await, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn health_answers_on_any_address_the_same_way() {
    let Some(s) = site().await else { return };
    first_board(&s, "anna").await;
    for h in [
        "healthcheck.railway.app",
        "prfc.test",
        "anna.prfc.test",
        "nobody.prfc.test",
    ] {
        let (st, b) = get(h, "/health").send(&s.app).await;
        assert_eq!(st, StatusCode::OK, "{h}");
        assert_eq!(b, json!({"status": "ok", "db": "ok"}), "{h}");
    }
}

#[tokio::test]
async fn no_other_website_gets_a_browser_answer_not_even_another_board() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    invited_board(&s, "anna", &a, "bala").await;
    for origin in [
        "https://bala.prfc.test",
        "https://prfc.test",
        "https://evil.test",
        "null",
    ] {
        for h in ["anna.prfc.test", "prfc.test"] {
            for method in [Method::OPTIONS, Method::GET] {
                let req = Request::builder()
                    .method(method)
                    .uri("/records")
                    .header("host", h)
                    .header("origin", origin)
                    .header("access-control-request-method", "GET")
                    .body(Body::empty())
                    .unwrap();
                let res = s.app.clone().oneshot(req).await.unwrap();
                let allowed = res.headers().get("access-control-allow-origin");
                assert!(allowed.is_none(), "{origin} on {h}");
            }
        }
    }
}

// ---------------------------------------------------------------- names

#[tokio::test]
async fn a_taken_name_comes_back_with_five_free_suggestions() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "prashant").await;
    let (_, b) = get(ROOT, "/names/check?name=zoe").send(&s.app).await;
    assert_eq!((&b["free"], &b["name"]), (&json!(true), &json!("zoe")));

    // Make two of the plainest ideas taken as well: they must not be offered.
    invited_board(&s, "prashant", &a, "prashant-board").await;
    invited_board(&s, "prashant", &a, "prashant-home").await;
    for asked in ["prashant", "Prashant", "PRASHANT"] {
        let path = format!("/names/check?name={asked}");
        let (st, b) = get(ROOT, &path).send(&s.app).await;
        assert_eq!((st, &b["free"]), (StatusCode::OK, &json!(false)));
        let ideas: Vec<String> = serde_json::from_value(b["suggestions"].clone()).unwrap();
        assert_eq!(ideas.len(), 5, "{ideas:?}");
        for i in &ideas {
            assert!(names::parse(i).is_ok() && !names::is_reserved(i), "{i}");
            let taken = ["prashant", "prashant-board", "prashant-home"];
            assert!(!taken.contains(&i.as_str()), "{i}");
            let path = format!("/names/check?name={i}");
            let (_, again) = get(ROOT, &path).send(&s.app).await;
            assert_eq!(again["free"], json!(true), "{i} offered but not free");
        }
    }
}

#[tokio::test]
async fn reserved_suspended_and_wrong_names_are_not_free() {
    let Some(s) = site().await else { return };
    first_board(&s, "anna").await;
    run(&s.control, "UPDATE tenants SET status = 'suspended'").await;
    for (asked, problem) in [
        ("admin", false),
        ("anna", false),
        ("9x", true),
        ("pr%D0%B0shant", true),
    ] {
        let path = format!("/names/check?name={asked}");
        let (st, b) = get(ROOT, &path).send(&s.app).await;
        assert_eq!((st, &b["free"]), (StatusCode::OK, &json!(false)), "{asked}");
        assert_eq!(b["problem"].is_string(), problem, "{asked}: {b}");
    }
}

#[tokio::test]
async fn the_name_check_is_rate_limited_per_address() {
    let Some(s) = site().await else { return };
    let check = || get(ROOT, "/names/check?name=zoe");
    for _ in 0..30 {
        assert_eq!(check().ip("10.9.9.9").status(&s.app).await, StatusCode::OK);
    }
    let st = check().ip("10.9.9.9").status(&s.app).await;
    assert_eq!(st, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(check().ip("10.9.9.8").status(&s.app).await, StatusCode::OK);
}

#[tokio::test]
async fn when_many_people_want_one_name_exactly_one_gets_it() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let mut codes = Vec::new();
    for _ in 0..6 {
        codes.push(invite(&s, "anna", &a).await);
    }
    let results = together(codes.iter().map(|c| create(&s, c, "zoe")).collect()).await;
    let won = results.iter().filter(|r| r.0 == StatusCode::CREATED);
    assert_eq!(won.count(), 1, "{results:?}");
    for ((st, b), code) in results.iter().zip(&codes) {
        if *st == StatusCode::CREATED {
            continue;
        }
        // The loser gets fresh ideas, and the invite is still good for one of them.
        assert_eq!(*st, StatusCode::CONFLICT, "{b}");
        // (Another loser may have taken the same idea a moment earlier: then the next one.)
        let mut made = false;
        for idea in b["suggestions"].as_array().expect("suggestions") {
            let st = create(&s, code, idea.as_str().unwrap()).await.0;
            made = st == StatusCode::CREATED;
            if made {
                break;
            }
            assert_eq!(st, StatusCode::CONFLICT);
        }
        assert!(made, "{b}");
    }
}

// ---------------------------------------------------------------- invites and making a board

#[tokio::test]
async fn an_invite_makes_one_board_only() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    assert_eq!(create(&s, &code, "bala").await.0, StatusCode::CREATED);
    assert_eq!(create(&s, &code, "chitra").await.0, StatusCode::FORBIDDEN);
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 2);
}

#[tokio::test]
async fn one_invite_used_many_times_at_the_same_moment_makes_one_board() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    let wanted = ["bala", "chitra", "deepa", "esha"];
    let results = together(wanted.iter().map(|n| create(&s, &code, n)).collect()).await;
    let won = results.iter().filter(|r| r.0 == StatusCode::CREATED);
    assert_eq!(won.count(), 1, "{results:?}");
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 2);
}

#[tokio::test]
async fn a_taken_name_does_not_use_the_invite_up() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    let (st, b) = create(&s, &code, "anna").await;
    assert_eq!(st, StatusCode::CONFLICT);
    let idea = b["suggestions"][0].as_str().unwrap();
    assert_eq!(create(&s, &code, idea).await.0, StatusCode::CREATED);
}

#[tokio::test]
async fn wrong_expired_and_missing_invites_are_refused() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    run(
        &s.control,
        "UPDATE invites SET expires_at = now() - interval '1 second'",
    )
    .await;
    for c in [code.as_str(), "made-up", ""] {
        let st = create(&s, c, "bala").await.0;
        assert_eq!(st, StatusCode::FORBIDDEN, "{c}");
    }
    let none = post(ROOT, "/boards", json!({"name": "bala"}));
    assert_eq!(none.status(&s.app).await, StatusCode::FORBIDDEN);
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 1);
}

#[tokio::test]
async fn invites_last_seven_days_and_only_their_hash_is_stored() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    let (hash, days): (Vec<u8>, f64) = sqlx::query_as(
        "SELECT code_hash, (extract(epoch FROM expires_at - now()) / 86400)::float8 FROM invites",
    )
    .fetch_one(&s.control)
    .await
    .unwrap();
    assert_eq!(hash, security::hash_secret(&code));
    assert!((6.9..=7.0).contains(&days), "{days}");
}

#[tokio::test]
async fn only_a_board_that_may_invite_can_invite() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let b = invited_board(&s, "anna", &a, "bala").await;
    let (_, info) = get(&host("anna"), "/board").token(&a).send(&s.app).await;
    assert_eq!(info, json!({"name": "anna", "can_invite": true}));
    let (_, info) = get(&host("bala"), "/board").token(&b).send(&s.app).await;
    assert_eq!(info, json!({"name": "bala", "can_invite": false}));
    let refused = post(&host("bala"), "/invites", json!({})).token(&b);
    assert_eq!(refused.status(&s.app).await, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn an_invite_dies_when_its_board_may_no_longer_invite() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    run(&s.control, "UPDATE tenants SET can_invite = false").await;
    assert_eq!(create(&s, &code, "bala").await.0, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn open_invites_are_capped() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    for _ in 0..20 {
        invite(&s, "anna", &a).await;
    }
    let more = post(&host("anna"), "/invites", json!({})).token(&a);
    assert_eq!(more.status(&s.app).await, StatusCode::CONFLICT);
}

#[tokio::test]
async fn bad_and_reserved_names_cannot_be_taken() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    for bad in ["ab", "x--y", "pr\u{430}shant", "\"; DROP DATABASE x; --"] {
        let st = create(&s, &code, bad).await.0;
        assert_eq!(st, StatusCode::BAD_REQUEST, "{bad}");
    }
    assert_eq!(create(&s, &code, "admin").await.0, StatusCode::CONFLICT);
    assert_eq!(create(&s, &code, "Bala").await.0, StatusCode::CREATED);
    let stored = "SELECT count(*) FROM tenants WHERE name = 'bala'";
    assert_eq!(count(&s.control, stored).await, 1);
}

#[tokio::test]
async fn making_boards_is_rate_limited_per_address() {
    let Some(s) = site().await else { return };
    let guess = || post(ROOT, "/boards", json!({"invite": "guess", "name": "zoe"})).ip("10.7.7.7");
    for _ in 0..10 {
        assert_eq!(guess().status(&s.app).await, StatusCode::FORBIDDEN);
    }
    let st = guess().status(&s.app).await;
    assert_eq!(st, StatusCode::TOO_MANY_REQUESTS);
}

// ---------------------------------------------------------------- the first board, start codes

#[tokio::test]
async fn the_setup_token_makes_the_first_board_once() {
    let Some(s) = site().await else { return };
    let make = |name: &str, token: &str| post(ROOT, "/boards", json!({"name": name})).setup(token);
    let st = make("anna", "wrong").status(&s.app).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    first_board(&s, "anna").await;
    let st = make("zoe", SETUP).status(&s.app).await;
    assert_eq!(st, StatusCode::CONFLICT);
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 1);
}

#[tokio::test]
async fn a_start_code_works_once_on_its_own_board_only() {
    let Some(s) = site().await else { return };
    let a = first_board(&s, "anna").await;
    let mut codes = Vec::new();
    for n in ["bala", "chitra"] {
        let (_, b) = create(&s, &invite(&s, "anna", &a).await, n).await;
        codes.push(text(&b, "start"));
    }
    let setup =
        |board: &str, code: &str| post(&host(board), "/setup", json!({"name": "x"})).setup(code);
    let other = setup("bala", &codes[1]).status(&s.app).await;
    assert_eq!(other, StatusCode::FORBIDDEN);
    // The server's own setup token opens no board in this mode.
    let server = setup("bala", SETUP).status(&s.app).await;
    assert_eq!(server, StatusCode::FORBIDDEN);
    let own = setup("bala", &codes[0]).status(&s.app).await;
    assert_eq!(own, StatusCode::CREATED);
    let again = setup("bala", &codes[0]).status(&s.app).await;
    assert_eq!(again, StatusCode::FORBIDDEN);
    run(
        &s.control,
        "UPDATE tenants SET start_expires_at = now() - interval '1 second'",
    )
    .await;
    let late = setup("chitra", &codes[1]).status(&s.app).await;
    assert_eq!(late, StatusCode::FORBIDDEN);
}

// ---------------------------------------------------------------- failures leave nothing

#[tokio::test]
async fn a_board_that_cannot_be_finished_leaves_no_row_and_no_database() {
    let Some(mut set) = settings().await else {
        return;
    };
    // The database gets made, then its tables fail half way.
    let dir = std::env::temp_dir().join(format!("prfc_w1_{}", Uuid::new_v4().simple()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("0001_half.sql"), "CREATE TABLE half (id INT);").unwrap();
    std::fs::write(dir.join("0002_broken.sql"), "CREATE TABLE broken (").unwrap();
    let broken = sqlx::migrate::Migrator::new(dir.as_path()).await.unwrap();
    set.board_migrations = Box::leak(Box::new(broken));
    let prefix = format!("w1_x{}_", &Uuid::new_v4().simple().to_string()[..8]);
    set.db_prefix = prefix.clone();
    let s = site_with(set).await;
    let (st, b) = post(ROOT, "/boards", json!({"name": "anna"}))
        .setup(SETUP)
        .send(&s.app)
        .await;
    assert_eq!(st, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(b, json!({"error": "server error"}));
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 0);
    assert_eq!(databases_like(&s, &prefix).await, 0);
}

#[tokio::test]
async fn a_failed_board_gives_the_name_and_the_invite_back() {
    let Some(set) = settings().await else { return };
    let good = site_with(set.clone()).await;
    let a = first_board(&good, "anna").await;
    let code = invite(&good, "anna", &a).await;
    // The same control database, seen by a server whose login may not make databases.
    let role = format!("w1_role_{}", Uuid::new_v4().simple());
    for sql in [
        format!("CREATE ROLE {role} LOGIN PASSWORD 'w1_only'"),
        format!("GRANT ALL ON ALL TABLES IN SCHEMA public TO {role}"),
        format!("GRANT ALL ON SCHEMA public TO {role}"),
    ] {
        run(&good.control, &sql).await;
    }
    let mut weak = set.clone();
    weak.control = weak.control.username(&role).password("w1_only");
    let bad = site_with(weak).await;
    let st = create(&bad, &code, "bala").await.0;
    assert_eq!(st, StatusCode::INTERNAL_SERVER_ERROR);
    let rows = count(&good.control, "SELECT count(*) FROM tenants").await;
    assert_eq!(rows, 1);
    assert_eq!(create(&good, &code, "bala").await.0, StatusCode::CREATED);
}

#[tokio::test]
async fn a_board_left_half_made_by_a_crash_is_cleared_at_the_next_start() {
    let Some(set) = settings().await else { return };
    let s = site_with(set.clone()).await;
    let a = first_board(&s, "anna").await;
    let code = invite(&s, "anna", &a).await;
    let (old, young) = (Uuid::new_v4(), Uuid::new_v4());
    for (id, name, minutes) in [(old, "crashed", 60), (young, "still-going", 0)] {
        let db = format!("w1_t_{}", id.simple());
        run(&s.control, &format!("CREATE DATABASE {db}")).await;
        sqlx::query(
            "INSERT INTO tenants (id, name, db_name, status, invited_by, created_at)
             VALUES ($1, $2, $3, 'creating', (SELECT id FROM tenants WHERE name = 'anna'),
                     now() - make_interval(mins => $4))",
        )
        .bind(id)
        .bind(name)
        .bind(db)
        .bind(minutes)
        .execute(&s.control)
        .await
        .unwrap();
    }
    run(
        &s.control,
        &format!("UPDATE invites SET used_at = now(), board = '{old}'"),
    )
    .await;
    let s = site_with(set).await;
    let left = |id: Uuid| format!("w1_t_{}", id.simple());
    assert_eq!(databases_like(&s, &left(old)).await, 0);
    assert_eq!(databases_like(&s, &left(young)).await, 1);
    let creating = "SELECT count(*) FROM tenants WHERE status = 'creating'";
    assert_eq!(count(&s.control, creating).await, 1);
    assert_eq!(create(&s, &code, "crashed").await.0, StatusCode::CREATED);
}

// ---------------------------------------------------------------- pools

#[tokio::test]
async fn the_pool_cap_holds_with_more_boards_than_the_cap() {
    let Some(mut set) = settings().await else {
        return;
    };
    set.max_open = 2;
    let prefix = format!("w1_p{}_", &Uuid::new_v4().simple().to_string()[..8]);
    set.db_prefix = prefix.clone();
    let s = site_with(set).await;
    let a = first_board(&s, "anna").await;
    let mut boards = vec![(host("anna"), a.clone())];
    for n in ["bala", "chitra", "deepa", "esha"] {
        boards.push((host(n), invited_board(&s, "anna", &a, n).await));
    }
    let mut most = 0i64;
    for _ in 0..4 {
        let mut calls = Vec::new();
        for (h, t) in &boards {
            for _ in 0..4 {
                calls.push(get(h, "/records").token(t).send(&s.app));
            }
        }
        for (st, b) in together(calls).await {
            assert_eq!(st, StatusCode::OK, "{b}");
        }
        assert!(s.tenants.open_boards().await <= 2);
        let n: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM pg_stat_activity WHERE starts_with(datname, $1)",
        )
        .bind(&prefix)
        .fetch_one(&s.control)
        .await
        .unwrap();
        most = most.max(n);
    }
    assert!((1..=4).contains(&most), "2 boards x 2 at most, saw {most}");
}

#[tokio::test]
async fn when_every_pool_is_busy_the_caller_is_told_to_try_again() {
    let Some(mut set) = settings().await else {
        return;
    };
    set.max_open = 1;
    set.wait = Duration::from_millis(200);
    let s = site_with(set).await;
    let a = first_board(&s, "anna").await;
    let b = invited_board(&s, "anna", &a, "bala").await;
    let anna = s.tenants.find("anna").await.unwrap().unwrap();
    let held = s.tenants.open(&anna).await.unwrap();
    let ask = || get(&host("bala"), "/records").token(&b);
    let st = ask().status(&s.app).await;
    assert_eq!(st, StatusCode::SERVICE_UNAVAILABLE);
    drop(held);
    assert_eq!(ask().status(&s.app).await, StatusCode::OK);
}

// ---------------------------------------------------------------- the website's files

#[tokio::test]
async fn the_website_is_served_on_the_root_and_on_boards() {
    let Some(mut set) = settings().await else {
        return;
    };
    let dir = std::env::temp_dir().join(format!("prfc_w1_{}", Uuid::new_v4().simple()));
    std::fs::create_dir_all(dir.join("web/assets")).unwrap();
    std::fs::write(dir.join("web/index.html"), "<!doctype html>board").unwrap();
    std::fs::write(dir.join("web/assets/app.js"), "1").unwrap();
    std::fs::write(dir.join("secret.env"), "never").unwrap();
    set.web_dir = Some(dir.join("web"));
    let s = site_with(set).await;
    let a = first_board(&s, "anna").await;
    let h = host("anna");
    let forever = "public, max-age=31536000, immutable";
    for (h, path, kind, cache) in [
        (ROOT, "/", "text/html", "no-cache"),
        (ROOT, "/join", "text/html", "no-cache"),
        (h.as_str(), "/", "text/html", "no-cache"),
        (h.as_str(), "/assets/app.js", "javascript", forever),
    ] {
        let res = get(h, path).raw(&s.app).await;
        assert_eq!(res.status(), StatusCode::OK, "{h}{path}");
        let heads = res.headers();
        let given = heads["content-type"].to_str().unwrap();
        assert!(given.contains(kind), "{path}: {given}");
        assert_eq!(heads["cache-control"], cache, "{path}");
        assert_eq!(heads["x-content-type-options"], "nosniff");
        assert_eq!(heads["x-frame-options"], "DENY");
        assert_eq!(heads["referrer-policy"], "no-referrer");
    }
    for path in [
        "/assets/../../secret.env",
        "/assets/%2e%2e/%2e%2e/secret.env",
        "/assets/..%5c..%5csecret.env",
        "/secret.env",
        "/assets/none.js",
    ] {
        let st = get(&h, path).status(&s.app).await;
        assert_eq!(st, StatusCode::NOT_FOUND, "{path}");
    }
    let res = get("nobody.prfc.test", "/assets/app.js").raw(&s.app).await;
    assert_eq!(res.status(), StatusCode::NOT_FOUND);
    let res = get(&h, "/records").token(&a).raw(&s.app).await;
    assert_eq!(res.headers()["cache-control"], "no-store");
}

// ---------------------------------------------------------------- moving the single board in

#[tokio::test]
async fn the_old_single_board_moves_in_whole_and_the_old_one_stays_as_it_was() {
    let Some(set) = settings().await else { return };
    let s = site_with(set.clone()).await;
    // An old board: made the old way, in a database of its own.
    let old_name = format!("w1_old_{}", Uuid::new_v4().simple());
    run(&s.control, &format!("CREATE DATABASE {old_name}")).await;
    let from = set.control.clone().database(&old_name);
    let old = PgPool::connect_with(from.clone()).await.unwrap();
    prfc_server::MIGRATOR.run(&old).await.unwrap();
    let token = security::new_secret();
    sqlx::query("INSERT INTO devices (id, name, token_hash) VALUES ($1, 'laptop', $2)")
        .bind(Uuid::new_v4())
        .bind(security::hash_secret(&token))
        .execute(&old)
        .await
        .unwrap();
    run(
        &old,
        "INSERT INTO records (id, version, envelope)
         SELECT gen_random_uuid(), 1, decode('01' || repeat(md5(n::text), 3), 'hex')
         FROM generate_series(1, 350) n",
    )
    .await;

    let moved = move_board(&s.tenants, from.clone(), "prashant")
        .await
        .unwrap();
    assert_eq!((moved.devices, moved.records), (1, 350));
    assert_eq!(count(&old, "SELECT count(*) FROM records").await, 350);

    // The same login works at the new address, with the same records in the same order.
    let h = host("prashant");
    let all = get(&h, "/records?limit=1000").token(&token);
    let (st, page) = all.send(&s.app).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(page["records"].as_array().unwrap().len(), 350);
    let last = count(&old, "SELECT max(seq) FROM records").await;
    assert_eq!(page["next"], json!(last));
    // New records go after the moved ones, so no device misses them.
    let push = post(&h, "/records", one_record(3)).token(&token);
    assert_eq!(push.send(&s.app).await.1["accepted"], 1);
    let after = format!("/records?after={last}");
    let (_, page) = get(&h, &after).token(&token).send(&s.app).await;
    assert_eq!(page["records"].as_array().unwrap().len(), 1);
    // It is the owner's board: it may invite, and only one board can be moved in.
    let (_, info) = get(&h, "/board").token(&token).send(&s.app).await;
    assert_eq!(info["can_invite"], json!(true));
    assert!(move_board(&s.tenants, from, "second").await.is_err());
    assert_eq!(count(&s.control, "SELECT count(*) FROM tenants").await, 1);
}
