//! API errors. Messages are short and never include internal details.

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

#[derive(Debug)]
pub enum ApiError {
    BadRequest(&'static str),
    Unauthorized,
    Forbidden,
    NotFound,
    Conflict(&'static str),
    TooManyRequests,
    NoDatabase,
    Internal,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, msg) = match self {
            ApiError::BadRequest(m) => (StatusCode::BAD_REQUEST, m),
            ApiError::Unauthorized => (StatusCode::UNAUTHORIZED, "not logged in"),
            ApiError::Forbidden => (StatusCode::FORBIDDEN, "not allowed"),
            ApiError::NotFound => (StatusCode::NOT_FOUND, "not found"),
            ApiError::Conflict(m) => (StatusCode::CONFLICT, m),
            ApiError::TooManyRequests => (
                StatusCode::TOO_MANY_REQUESTS,
                "too many attempts, wait a minute",
            ),
            ApiError::NoDatabase => (StatusCode::SERVICE_UNAVAILABLE, "database not configured"),
            ApiError::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "server error"),
        };
        (status, Json(json!({ "error": msg }))).into_response()
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        // Logged without any request data; the caller only sees "server error".
        tracing::error!(error = %e, "database error");
        ApiError::Internal
    }
}
