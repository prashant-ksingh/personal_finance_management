//! Serving many boards: the address decides which one. `<root>` itself serves only sign-up and
//! the name check; `<name>.<root>` serves that person's board from its own database.
//!
//! The website and the API share one address, so no other site (not even another board) needs a
//! cross-origin answer, and none is ever given.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Query, Request, State};
use axum::http::request::Parts;
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use tower::ServiceExt;
use tower_http::services::{ServeDir, ServeFile};

use crate::error::ApiError;
use crate::names;
use crate::security::{client_key, Device, GENERAL, NAME_CHECK, SENSITIVE};
use crate::tenants::{Claim, CreateError, Tenants, INVITE_DAYS, START_DAYS};
use crate::{AppState, MAX_BODY_BYTES, SAFETY_HEADERS};

#[derive(Clone)]
struct Front {
    tenants: Arc<Tenants>,
    root: Router,
}

pub fn app(tenants: Arc<Tenants>) -> Router {
    let root = Router::new()
        .route("/names/check", get(check_name))
        .route("/boards", post(create_board))
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .with_state(tenants.clone());
    Router::new()
        .fallback(serve)
        .with_state(Front { tenants, root })
}

enum Place {
    Root,
    Board(String),
    Nowhere,
}

/// Reads the address the request was sent to. Forwarded-host headers are not trusted.
fn place(req: &Parts, root: &str) -> Place {
    let host = req
        .headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .or_else(|| req.uri.authority().map(|a| a.as_str()))
        .unwrap_or("");
    let host = host.split(':').next().unwrap_or("");
    let host = host.strip_suffix('.').unwrap_or(host).to_ascii_lowercase();
    if host == root {
        return Place::Root;
    }
    match host.strip_suffix(root).and_then(|h| h.strip_suffix('.')) {
        Some("www") => Place::Root,
        Some(name) if names::parse(name).as_deref() == Ok(name) => Place::Board(name.to_string()),
        _ => Place::Nowhere,
    }
}

async fn serve(State(front): State<Front>, req: Request) -> Response {
    let mut res = answer(&front, req).await;
    let headers = res.headers_mut();
    for (name, value) in SAFETY_HEADERS {
        // Only the website's files choose their own caching; everything else is never stored.
        if name != header::CACHE_CONTROL || !headers.contains_key(&name) {
            headers.insert(name, HeaderValue::from_static(value));
        }
    }
    res
}

async fn answer(front: &Front, req: Request) -> Response {
    let tenants = &front.tenants;
    let (req, body) = req.into_parts();
    // The same on every address, so it says nothing about which boards exist.
    if req.uri.path() == "/health" {
        let db = if tenants.healthy().await {
            "ok"
        } else {
            "error"
        };
        return Json(json!({ "status": "ok", "db": db })).into_response();
    }
    let place = place(&req, &tenants.settings.root_domain);
    if !matches!(place, Place::Board(_)) {
        // Board routes count the request themselves.
        if let Err(e) = limited(tenants, &req) {
            return e.into_response();
        }
    }
    match place {
        Place::Nowhere => nothing_here(&req),
        Place::Root => match website(web_dir(tenants), &req, true).await {
            Some(page) => page,
            None => pass(&front.root, req, body).await,
        },
        Place::Board(name) => match tenants.find(&name).await {
            Err(e) => e.into_response(),
            Ok(None) => match limited(tenants, &req) {
                Err(e) => e.into_response(),
                Ok(()) => nothing_here(&req),
            },
            Ok(Some(t)) => {
                if let Some(page) = website(web_dir(tenants), &req, false).await {
                    return page;
                }
                match tenants.open(&t).await {
                    // Held until the answer is ready, so its connections stay open.
                    Ok(board) => pass(&board.router, req, body).await,
                    Err(e) => e.into_response(),
                }
            }
        },
    }
}

fn limited(tenants: &Tenants, req: &Parts) -> Result<(), ApiError> {
    let ip = req.extensions.get::<ConnectInfo<SocketAddr>>();
    let who = client_key(&req.headers, ip, tenants.settings.trust_proxy);
    tenants.limiter.check(&who, GENERAL)
}

async fn pass(router: &Router, req: Parts, body: Body) -> Response {
    let wants_page = wants_page(&req);
    let res = match router.clone().oneshot(Request::from_parts(req, body)).await {
        Ok(res) => res,
        Err(never) => match never {},
    };
    // An unmatched path answers like an unknown board does.
    if res.status() == StatusCode::NOT_FOUND && !res.headers().contains_key(header::CONTENT_TYPE) {
        return not_found(wants_page);
    }
    res
}

fn wants_page(req: &Parts) -> bool {
    req.method == Method::GET
        && req
            .headers
            .get(header::ACCEPT)
            .and_then(|a| a.to_str().ok())
            .is_some_and(|a| a.contains("text/html"))
}

/// One answer for unknown, inactive and impossible addresses alike.
fn nothing_here(req: &Parts) -> Response {
    not_found(wants_page(req))
}

fn not_found(page: bool) -> Response {
    if page {
        let text = "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\">\
            <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\
            <title>PRFC</title><h1>Nothing here</h1><p>There is no page at this address. Check the spelling.</p></html>";
        return (StatusCode::NOT_FOUND, Html(text)).into_response();
    }
    ApiError::NotFound.into_response()
}

// ---------------------------------------------------------------- the website's files

fn web_dir(tenants: &Tenants) -> Option<&Path> {
    tenants.settings.web_dir.as_deref()
}

/// A single board that serves the website at its own address too (PRFC_WEB_DIR).
pub fn with_website(api: Router, dir: PathBuf) -> Router {
    Router::new().fallback(move |req: Request| async move {
        let (req, body) = req.into_parts();
        let mut res = match website(Some(&dir), &req, false).await {
            Some(page) => page,
            None => pass(&api, req, body).await,
        };
        for (name, value) in SAFETY_HEADERS {
            res.headers_mut()
                .entry(name)
                .or_insert(HeaderValue::from_static(value));
        }
        res
    })
}

/// The built website: its one page, and the files under /assets (named by their content, so
/// browsers may keep them). Anything else is not a website file.
async fn website(dir: Option<&Path>, req: &Parts, root: bool) -> Option<Response> {
    let dir = dir?;
    if req.method != Method::GET && req.method != Method::HEAD {
        return None;
    }
    let path = req.uri.path();
    let is_page = path == "/" || (root && path == "/join");
    if !is_page && !path.starts_with("/assets/") {
        return None;
    }
    let mut ask = Request::new(Body::empty());
    *ask.method_mut() = req.method.clone();
    *ask.uri_mut() = req.uri.clone();
    let (res, cache) = if is_page {
        let file = ServeFile::new(dir.join("index.html"));
        (file.oneshot(ask).await.into_response(), "no-cache")
    } else {
        let files = ServeDir::new(dir).append_index_html_on_directories(false);
        let forever = "public, max-age=31536000, immutable";
        (files.oneshot(ask).await.into_response(), forever)
    };
    if !res.status().is_success() {
        return Some(nothing_here(req));
    }
    let mut res = res;
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    Some(res)
}

// ---------------------------------------------------------------- sign-up (root address)

#[derive(Deserialize)]
struct CheckQuery {
    name: String,
}

struct Caller(String);

impl axum::extract::FromRequestParts<Arc<Tenants>> for Caller {
    type Rejection = ApiError;
    async fn from_request_parts(
        parts: &mut Parts,
        tenants: &Arc<Tenants>,
    ) -> Result<Self, Self::Rejection> {
        Ok(Caller(client_key(
            &parts.headers,
            parts.extensions.get::<ConnectInfo<SocketAddr>>(),
            tenants.settings.trust_proxy,
        )))
    }
}

/// Is this name free? If not, up to five that are. Limited, so nobody can list who uses PRFC.
async fn check_name(
    State(tenants): State<Arc<Tenants>>,
    Caller(who): Caller,
    Query(q): Query<CheckQuery>,
) -> Result<Json<Value>, ApiError> {
    tenants.limiter.check(&who, NAME_CHECK)?;
    match names::parse(&q.name) {
        Ok(name) if tenants.is_free(&name).await? => Ok(Json(
            json!({ "name": name, "free": true, "suggestions": [] }),
        )),
        Ok(name) => {
            let ideas = tenants.suggest(&name).await?;
            Ok(Json(
                json!({ "name": name, "free": false, "suggestions": ideas }),
            ))
        }
        Err(problem) => {
            let ideas = tenants.suggest(&q.name).await?;
            Ok(Json(
                json!({ "free": false, "problem": problem, "suggestions": ideas }),
            ))
        }
    }
}

#[derive(Deserialize)]
struct CreateBody {
    invite: Option<String>,
    name: String,
}

/// Makes a board from an invite, or the owner's first board with the server's setup token.
async fn create_board(
    State(tenants): State<Arc<Tenants>>,
    Caller(who): Caller,
    headers: HeaderMap,
    Json(body): Json<CreateBody>,
) -> Result<Response, ApiError> {
    tenants.limiter.check(&who, SENSITIVE)?;
    let token = headers
        .get("x-prfc-setup-token")
        .and_then(|v| v.to_str().ok());
    let claim = match (body.invite, token) {
        (Some(code), _) => Claim::Invite(code),
        (None, Some(token)) => Claim::SetupToken(token.to_string()),
        (None, None) => return Err(ApiError::Forbidden),
    };
    let refuse = |status: StatusCode, error: &'static str, ideas: Vec<String>| {
        (
            status,
            Json(json!({ "error": error, "suggestions": ideas })),
        )
            .into_response()
    };
    match tenants.create(&body.name, claim).await {
        Ok(made) => {
            let answer =
                json!({ "name": made.name, "start": made.start, "expires_in_days": START_DAYS });
            Ok((StatusCode::CREATED, Json(answer)).into_response())
        }
        Err(CreateError::Taken) => {
            let ideas = tenants.suggest(&body.name).await?;
            Ok(refuse(StatusCode::CONFLICT, "that name is taken", ideas))
        }
        Err(CreateError::BadName(problem)) => {
            let ideas = tenants.suggest(&body.name).await?;
            Ok(refuse(StatusCode::BAD_REQUEST, problem, ideas))
        }
        Err(CreateError::Api(e)) => Err(e),
    }
}

// ---------------------------------------------------------------- on a board (its devices only)

/// What this board may do, for its own devices. 404 on a single-board server.
pub async fn board_info(
    State(state): State<AppState>,
    _device: Device,
) -> Result<Json<Value>, ApiError> {
    let board = state.board.as_ref().ok_or(ApiError::NotFound)?;
    let can_invite = board.tenants()?.can_invite(board.id).await?;
    Ok(Json(
        json!({ "name": board.name, "can_invite": can_invite }),
    ))
}

/// A one-time invite for someone else to make a board.
pub async fn make_invite(
    State(state): State<AppState>,
    _device: Device,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let board = state.board.as_ref().ok_or(ApiError::NotFound)?;
    let code = board.tenants()?.invite(board.id).await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({ "code": code, "expires_in_days": INVITE_DAYS })),
    ))
}
