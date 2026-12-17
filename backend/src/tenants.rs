//! Boards and their databases. Each person's board ("tenant") has a PostgreSQL database of its
//! own; the control database only says which boards exist and where they are. It holds no
//! records and no keys.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use axum::Router;
use sqlx::migrate::Migrator;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{Connection, PgConnection, PgPool};
use tokio::sync::{OnceCell, Semaphore};
use uuid::Uuid;

use crate::error::ApiError;
use crate::names;
use crate::security::{hash_secret, new_secret, secrets_equal, Limiter};
use crate::{routes_for, AppState, Config, MIGRATOR};

/// Migrations of the control database, built into the binary.
pub static CONTROL_MIGRATOR: Migrator = sqlx::migrate!("./control_migrations");

pub const INVITE_DAYS: i32 = 7;
/// How long a new board waits for its first device.
pub const START_DAYS: i32 = 7;
/// Most unused invites one board can have open.
pub const MAX_OPEN_INVITES: i64 = 20;
/// Names offered when the wanted one is taken.
pub const SUGGESTIONS: usize = 5;
/// Connections per board. With `max_open` this is the ceiling on board connections.
const BOARD_CONNECTIONS: u32 = 2;
const CONTROL_CONNECTIONS: u32 = 5;
/// How long an address is remembered, so most requests need no control lookup.
const REMEMBER: Duration = Duration::from_secs(15);
const REMEMBER_AT_MOST: usize = 10_000;
/// A board still being made after this long was cut off by a crash.
const STALE_MINUTES: i32 = 10;
const MOVE_PAGE: i64 = 100;

type Problem = Box<dyn std::error::Error + Send + Sync>;

/// Settings for serving many boards (see main.rs).
#[derive(Clone)]
pub struct Settings {
    /// Boards live at `<name>.<root_domain>`. Lower case, no port.
    pub root_domain: String,
    /// The control database. Its login must be allowed to make databases.
    pub control: PgConnectOptions,
    /// Makes the owner's first board (PRFC_SETUP_TOKEN).
    pub setup_token: Option<String>,
    pub trust_proxy: bool,
    /// The built website (index.html and assets/), served on every address.
    pub web_dir: Option<PathBuf>,
    /// Boards with open connections at the same time.
    pub max_open: usize,
    /// How long a request waits for room when all of them are busy.
    pub wait: Duration,
    /// Start of every board database's name; a-z, 0-9 and _ only.
    pub db_prefix: String,
    pub board_migrations: &'static Migrator,
}

impl Settings {
    pub fn new(root_domain: &str, control: PgConnectOptions) -> Self {
        Settings {
            root_domain: root_domain.to_ascii_lowercase(),
            control,
            setup_token: None,
            trust_proxy: false,
            web_dir: None,
            max_open: 30,
            wait: Duration::from_secs(5),
            db_prefix: "prfc_t_".into(),
            board_migrations: &MIGRATOR,
        }
    }
}

/// An active board.
#[derive(Clone, Debug, sqlx::FromRow)]
pub struct Tenant {
    pub id: Uuid,
    pub name: String,
    db_name: String,
    db_host: Option<String>,
}

/// What the board routes know about the board they serve (only with many boards).
#[derive(Clone)]
pub struct BoardContext {
    pub id: Uuid,
    pub name: String,
    tenants: Weak<Tenants>,
}

impl BoardContext {
    pub fn tenants(&self) -> Result<Arc<Tenants>, ApiError> {
        self.tenants.upgrade().ok_or(ApiError::Internal)
    }
}

/// A board with a pool. Whoever holds one keeps its connections from being closed.
pub struct OpenBoard {
    pub router: Router,
    pool: PgPool,
    ready: OnceCell<()>,
    last_used: Mutex<Instant>,
}

/// Who may make a board.
pub enum Claim {
    Invite(String),
    /// The server's setup token: the owner's first board, once.
    SetupToken(String),
}

#[derive(Debug)]
pub struct Created {
    pub name: String,
    /// One-time code that registers the board's first device.
    pub start: String,
}

#[derive(Debug)]
pub enum CreateError {
    BadName(&'static str),
    Taken,
    Api(ApiError),
}

impl<E: Into<ApiError>> From<E> for CreateError {
    fn from(e: E) -> Self {
        CreateError::Api(e.into())
    }
}

pub struct Tenants {
    pub settings: Settings,
    pub limiter: Arc<Limiter>,
    control: PgPool,
    remembered: Mutex<HashMap<String, (Instant, Option<Tenant>)>>,
    open: tokio::sync::Mutex<HashMap<Uuid, Arc<OpenBoard>>>,
    /// Boards whose tables this process has already brought up to date.
    up_to_date: Mutex<HashSet<Uuid>>,
    /// Making a database is heavy: two at a time.
    making: Semaphore,
}

impl Tenants {
    /// Connects to the control database, brings it up to date and clears what a crash left.
    pub async fn start(settings: Settings) -> Result<Arc<Self>, Problem> {
        let plain = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_';
        if settings.db_prefix.is_empty() || !settings.db_prefix.bytes().all(plain) {
            return Err("the database prefix may hold only a-z, 0-9 and _".into());
        }
        if settings.max_open == 0 {
            return Err("at least one board must be allowed to be open".into());
        }
        let control = PgPoolOptions::new()
            .max_connections(CONTROL_CONNECTIONS)
            .connect_with(settings.control.clone())
            .await?;
        CONTROL_MIGRATOR.run(&control).await?;
        let tenants = Arc::new(Tenants {
            settings,
            limiter: Arc::new(Limiter::default()),
            control,
            remembered: Mutex::default(),
            open: tokio::sync::Mutex::default(),
            up_to_date: Mutex::default(),
            making: Semaphore::new(2),
        });
        tenants.clear_stale().await?;
        Ok(tenants)
    }

    pub async fn healthy(&self) -> bool {
        sqlx::query("SELECT 1").execute(&self.control).await.is_ok()
    }

    // ------------------------------------------------------------ finding and opening

    /// The active board with this name. Unknown and inactive boards are both `None`.
    pub async fn find(&self, name: &str) -> Result<Option<Tenant>, ApiError> {
        if let Some((at, t)) = self.remembered.lock().expect("lock").get(name) {
            if at.elapsed() < REMEMBER {
                return Ok(t.clone());
            }
        }
        let found: Option<Tenant> = sqlx::query_as(
            "SELECT id, name, db_name, db_host FROM tenants WHERE name = $1 AND status = 'active'",
        )
        .bind(name)
        .fetch_optional(&self.control)
        .await?;
        let mut map = self.remembered.lock().expect("lock");
        if map.len() >= REMEMBER_AT_MOST {
            map.retain(|_, (at, _)| at.elapsed() < REMEMBER);
            if map.len() >= REMEMBER_AT_MOST {
                map.clear();
            }
        }
        map.insert(name.to_string(), (Instant::now(), found.clone()));
        Ok(found)
    }

    /// Looks the name up afresh next time.
    pub fn forget(&self, name: &str) {
        self.remembered.lock().expect("lock").remove(name);
    }

    pub async fn open_boards(&self) -> usize {
        self.open.lock().await.len()
    }

    fn options(&self, db_name: &str, db_host: Option<&str>) -> PgConnectOptions {
        let o = self.settings.control.clone().database(db_name);
        match db_host.map(|h| h.rsplit_once(':').unwrap_or((h, ""))) {
            None => o,
            Some((host, port)) => match port.parse() {
                Ok(port) => o.host(host).port(port),
                Err(_) => o.host(host),
            },
        }
    }

    /// The board with its connections, opening it if needed. At most `max_open` boards are open:
    /// the one unused for longest makes room, and when all are busy the request waits a little.
    pub async fn open(self: &Arc<Self>, t: &Tenant) -> Result<Arc<OpenBoard>, ApiError> {
        let give_up = Instant::now() + self.settings.wait;
        let board = loop {
            if let Some(board) = self.try_open(t).await {
                break board;
            }
            if Instant::now() >= give_up {
                return Err(ApiError::Busy);
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        };
        // Tables are brought up to date on the first opening, outside the lock, so a server with
        // many boards starts at once and one slow board holds nobody else up.
        board
            .ready
            .get_or_try_init(|| async {
                if !self.up_to_date.lock().expect("lock").contains(&t.id) {
                    self.settings.board_migrations.run(&board.pool).await?;
                    self.up_to_date.lock().expect("lock").insert(t.id);
                }
                Ok::<(), sqlx::migrate::MigrateError>(())
            })
            .await
            .map_err(|e| {
                tracing::error!(error = %e, board = %t.id, "board could not be opened");
                ApiError::Internal
            })?;
        Ok(board)
    }

    async fn try_open(self: &Arc<Self>, t: &Tenant) -> Option<Arc<OpenBoard>> {
        let mut open = self.open.lock().await;
        if let Some(board) = open.get(&t.id) {
            *board.last_used.lock().expect("lock") = Instant::now();
            return Some(board.clone());
        }
        if open.len() >= self.settings.max_open {
            // Only the map holds an idle board, and nobody can take it while we hold the lock.
            let idle = open
                .iter()
                .filter(|(_, b)| Arc::strong_count(b) == 1)
                .min_by_key(|(_, b)| *b.last_used.lock().expect("lock"))
                .map(|(id, _)| *id)?;
            let board = open.get(&idle)?.clone();
            // Closed before another opens, so the number of connections never goes over.
            board.pool.close().await;
            open.remove(&idle);
        }
        let pool = PgPoolOptions::new()
            .max_connections(BOARD_CONNECTIONS)
            .acquire_timeout(Duration::from_secs(10))
            .idle_timeout(Duration::from_secs(60))
            .connect_lazy_with(self.options(&t.db_name, t.db_host.as_deref()));
        let state = AppState {
            db: Some(pool.clone()),
            config: Arc::new(Config {
                setup_token: None,
                web_origin: None,
                trust_proxy: self.settings.trust_proxy,
            }),
            limiter: self.limiter.clone(),
            board: Some(BoardContext {
                id: t.id,
                name: t.name.clone(),
                tenants: Arc::downgrade(self),
            }),
        };
        let board = Arc::new(OpenBoard {
            router: routes_for(state),
            pool,
            ready: OnceCell::new(),
            last_used: Mutex::new(Instant::now()),
        });
        open.insert(t.id, board.clone());
        Some(board)
    }

    // ------------------------------------------------------------ names

    /// Whether nobody has the name. A suspended board keeps its name.
    pub async fn is_free(&self, name: &str) -> Result<bool, ApiError> {
        if names::is_reserved(name) {
            return Ok(false);
        }
        let taken: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM tenants WHERE name = $1)")
                .bind(name)
                .fetch_one(&self.control)
                .await?;
        Ok(!taken)
    }

    /// Free names close to the wanted one.
    pub async fn suggest(&self, wanted: &str) -> Result<Vec<String>, ApiError> {
        let mut ideas = names::candidates(wanted);
        let taken: Vec<String> =
            sqlx::query_scalar("SELECT name FROM tenants WHERE name = ANY($1)")
                .bind(&ideas)
                .fetch_all(&self.control)
                .await?;
        ideas.retain(|i| !taken.contains(i));
        ideas.truncate(SUGGESTIONS);
        Ok(ideas)
    }

    // ------------------------------------------------------------ invites

    pub async fn can_invite(&self, board: Uuid) -> Result<bool, ApiError> {
        let yes: Option<bool> = sqlx::query_scalar(
            "SELECT can_invite FROM tenants WHERE id = $1 AND status = 'active'",
        )
        .bind(board)
        .fetch_optional(&self.control)
        .await?;
        Ok(yes == Some(true))
    }

    /// A one-time invite. Only its hash is kept.
    pub async fn invite(&self, board: Uuid) -> Result<String, ApiError> {
        if !self.can_invite(board).await? {
            return Err(ApiError::Forbidden);
        }
        let open: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM invites
             WHERE created_by = $1 AND used_at IS NULL AND expires_at > now()",
        )
        .bind(board)
        .fetch_one(&self.control)
        .await?;
        if open >= MAX_OPEN_INVITES {
            return Err(ApiError::Conflict(
                "too many unused invites; wait until some are used or run out",
            ));
        }
        let code = new_secret();
        sqlx::query(
            "INSERT INTO invites (code_hash, created_by, expires_at)
             VALUES ($1, $2, now() + make_interval(days => $3))",
        )
        .bind(hash_secret(&code))
        .bind(board)
        .bind(INVITE_DAYS)
        .execute(&self.control)
        .await?;
        Ok(code)
    }

    // ------------------------------------------------------------ the first device

    /// Whether this is the unused start code of this board.
    pub async fn start_code_ok(&self, board: Uuid, code: &str) -> Result<bool, ApiError> {
        let ok = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM tenants
             WHERE id = $1 AND start_hash = $2 AND start_expires_at > now())",
        )
        .bind(board)
        .bind(hash_secret(code))
        .fetch_one(&self.control)
        .await?;
        Ok(ok)
    }

    pub async fn start_code_used(&self, board: Uuid) -> Result<(), ApiError> {
        sqlx::query("UPDATE tenants SET start_hash = NULL, start_expires_at = NULL WHERE id = $1")
            .bind(board)
            .execute(&self.control)
            .await?;
        Ok(())
    }

    // ------------------------------------------------------------ making a board

    /// Makes a board: its name, its database, its tables. If any step fails nothing is left and
    /// the invite can be used again.
    pub async fn create(self: &Arc<Self>, raw: &str, claim: Claim) -> Result<Created, CreateError> {
        let name = names::parse(raw).map_err(CreateError::BadName)?;
        let start = new_secret();
        let (tenants, n, s) = (self.clone(), name.clone(), start.clone());
        // On a task of its own: a caller who hangs up cannot leave a board half made.
        tokio::spawn(async move {
            let t = tenants.reserve(&n, &claim, &s).await?;
            tenants.build(&t, None).await
        })
        .await
        .map_err(|_| ApiError::Internal)??;
        Ok(Created { name, start })
    }

    /// Takes the name and uses up the invite together, or neither.
    async fn reserve(&self, name: &str, claim: &Claim, start: &str) -> Result<Tenant, CreateError> {
        let id = Uuid::new_v4();
        let mut tx = self.control.begin().await?;
        let invited_by: Option<Uuid> = match claim {
            Claim::SetupToken(given) => match &self.settings.setup_token {
                Some(expected) if secrets_equal(given, expected) => None,
                _ => return Err(ApiError::Forbidden.into()),
            },
            Claim::Invite(code) => Some(
                sqlx::query_scalar(
                    "UPDATE invites i SET used_at = now(), board = $2
                     FROM tenants t
                     WHERE i.code_hash = $1 AND i.used_at IS NULL AND i.expires_at > now()
                       AND t.id = i.created_by AND t.can_invite AND t.status = 'active'
                     RETURNING i.created_by",
                )
                .bind(hash_secret(code))
                .bind(id)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or(ApiError::Forbidden)?,
            ),
        };
        if names::is_reserved(name) {
            return Err(CreateError::Taken);
        }
        let t = self
            .insert_tenant(&mut tx, id, name, invited_by, Some(start))
            .await?;
        tx.commit().await?;
        Ok(t)
    }

    async fn insert_tenant(
        &self,
        tx: &mut PgConnection,
        id: Uuid,
        name: &str,
        invited_by: Option<Uuid>,
        start: Option<&str>,
    ) -> Result<Tenant, CreateError> {
        let db_name = format!("{}{}", self.settings.db_prefix, id.simple());
        let added = sqlx::query(
            "INSERT INTO tenants
               (id, name, db_name, status, can_invite, invited_by, start_hash, start_expires_at)
             VALUES ($1, $2, $3, 'creating', $4, $5, $6, now() + make_interval(days => $7))
             ON CONFLICT (name) DO NOTHING",
        )
        .bind(id)
        .bind(name)
        .bind(&db_name)
        .bind(invited_by.is_none())
        .bind(invited_by)
        .bind(start.map(hash_secret))
        .bind(START_DAYS)
        .execute(tx)
        .await;
        match added {
            Ok(r) if r.rows_affected() == 1 => Ok(Tenant {
                id,
                name: name.to_string(),
                db_name,
                db_host: None,
            }),
            Ok(_) => Err(CreateError::Taken),
            Err(e)
                if e.as_database_error().and_then(|d| d.constraint())
                    == Some("tenants_one_first_board") =>
            {
                Err(ApiError::Conflict("the first board is already set up; use an invite").into())
            }
            Err(e) => Err(e.into()),
        }
    }

    /// The database, its tables and (when moving a board in) its contents; then the board is live.
    async fn build(&self, t: &Tenant, from: Option<&PgConnectOptions>) -> Result<(), CreateError> {
        let built = match self.build_database(t, from).await {
            Ok(()) => sqlx::query("UPDATE tenants SET status = 'active' WHERE id = $1")
                .bind(t.id)
                .execute(&self.control)
                .await
                .map(|_| ())
                .map_err(Problem::from),
            Err(e) => Err(e),
        };
        if let Err(e) = built {
            tracing::error!(error = %e, board = %t.id, "board could not be made");
            if let Err(e) = self.clear(t.id, &t.db_name).await {
                // The next start clears it.
                tracing::error!(error = %e, board = %t.id, "half-made board not cleared yet");
            }
            return Err(ApiError::Internal.into());
        }
        self.forget(&t.name);
        Ok(())
    }

    async fn build_database(
        &self,
        t: &Tenant,
        from: Option<&PgConnectOptions>,
    ) -> Result<(), Problem> {
        let _turn = self.making.acquire().await?;
        // The identifier is the checked prefix and a UUID; nobody's text reaches this SQL.
        sqlx::query(&format!(
            "CREATE DATABASE \"{}\" TEMPLATE template0",
            t.db_name
        ))
        .execute(&self.control)
        .await?;
        let db = PgPoolOptions::new()
            .max_connections(1)
            .connect_with(self.options(&t.db_name, None))
            .await?;
        self.settings.board_migrations.run(&db).await?;
        if let Some(from) = from {
            copy_board(from, &db).await?;
        }
        db.close().await;
        Ok(())
    }

    /// Removes a board that was never finished: only ever one still marked `creating`.
    async fn clear(&self, id: Uuid, db_name: &str) -> Result<(), Problem> {
        let unfinished: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM tenants WHERE id = $1 AND db_name = $2 AND status = 'creating')",
        )
        .bind(id)
        .bind(db_name)
        .fetch_one(&self.control)
        .await?;
        if !unfinished || db_name != format!("{}{}", self.settings.db_prefix, id.simple()) {
            return Err("not an unfinished board of this server".into());
        }
        sqlx::query(&format!(
            "DROP DATABASE IF EXISTS \"{db_name}\" WITH (FORCE)"
        ))
        .execute(&self.control)
        .await?;
        let mut tx = self.control.begin().await?;
        sqlx::query("UPDATE invites SET used_at = NULL, board = NULL WHERE board = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        sqlx::query("DELETE FROM tenants WHERE id = $1 AND status = 'creating'")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(())
    }

    /// Boards a crash left half made. Young ones may still be in the making on another server.
    async fn clear_stale(&self) -> Result<(), Problem> {
        let stale: Vec<(Uuid, String)> = sqlx::query_as(
            "SELECT id, db_name FROM tenants
             WHERE status = 'creating' AND created_at < now() - make_interval(mins => $1)",
        )
        .bind(STALE_MINUTES)
        .fetch_all(&self.control)
        .await?;
        for (id, db_name) in stale {
            match self.clear(id, &db_name).await {
                Ok(()) => tracing::warn!(board = %id, "cleared a half-made board"),
                Err(e) => tracing::error!(error = %e, board = %id, "half-made board not cleared"),
            }
        }
        Ok(())
    }
}

// ---------------------------------------------------------------- moving the single board in

#[derive(Debug, PartialEq, sqlx::FromRow)]
pub struct Moved {
    pub devices: i64,
    pub records: i64,
    /// One fingerprint over every record, so the copy can be compared with the original.
    fingerprint: Option<String>,
}

const FINGERPRINT: &str = "SELECT (SELECT count(*) FROM devices) AS devices, count(*) AS records,
    md5(string_agg(seq || ':' || id || ':' || version || ':' || md5(envelope), ',' ORDER BY seq)) AS fingerprint
    FROM records";

/// One time: copies the single board used so far into a board of its own, as the owner's first
/// board. The old database is only read and stays as it was.
pub async fn move_board(
    tenants: &Arc<Tenants>,
    from: PgConnectOptions,
    raw: &str,
) -> Result<Moved, Problem> {
    let name = names::parse(raw)?;
    if names::is_reserved(&name) {
        return Err("that name is reserved".into());
    }
    let mut tx = tenants.control.begin().await?;
    let t = tenants
        .insert_tenant(&mut tx, Uuid::new_v4(), &name, None, None)
        .await
        .map_err(|e| format!("the board could not be added: {e:?}"))?;
    tx.commit().await?;
    tenants
        .build(&t, Some(&from))
        .await
        .map_err(|e| format!("the board could not be moved: {e:?}"))?;
    let mut db = PgConnection::connect_with(&tenants.options(&t.db_name, None)).await?;
    Ok(sqlx::query_as(FINGERPRINT).fetch_one(&mut db).await?)
}

type DeviceRow = (
    Uuid,
    String,
    Vec<u8>,
    chrono::DateTime<chrono::Utc>,
    Option<chrono::DateTime<chrono::Utc>>,
);
type RecordRow = (i64, Uuid, i64, Vec<u8>, chrono::DateTime<chrono::Utc>);

async fn copy_board(from: &PgConnectOptions, to: &PgPool) -> Result<(), Problem> {
    let mut source = PgConnection::connect_with(from).await?;
    // One unchanging, read-only view of the old board for the whole copy.
    let mut old = source.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        .execute(&mut *old)
        .await?;
    let mut new = to.begin().await?;
    let devices: Vec<DeviceRow> =
        sqlx::query_as("SELECT id, name, token_hash, created_at, revoked_at FROM devices")
            .fetch_all(&mut *old)
            .await?;
    for (id, name, token_hash, created_at, revoked_at) in devices {
        sqlx::query(
            "INSERT INTO devices (id, name, token_hash, created_at, revoked_at)
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(id)
        .bind(name)
        .bind(token_hash)
        .bind(created_at)
        .bind(revoked_at)
        .execute(&mut *new)
        .await?;
    }
    let mut after = 0i64;
    loop {
        let page: Vec<RecordRow> = sqlx::query_as(
            "SELECT seq, id, version, envelope, received_at FROM records
             WHERE seq > $1 ORDER BY seq LIMIT $2",
        )
        .bind(after)
        .bind(MOVE_PAGE)
        .fetch_all(&mut *old)
        .await?;
        let Some(last) = page.last() else { break };
        after = last.0;
        for (seq, id, version, envelope, received_at) in page {
            sqlx::query(
                "INSERT INTO records (seq, id, version, envelope, received_at)
                 VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(seq)
            .bind(id)
            .bind(version)
            .bind(envelope)
            .bind(received_at)
            .execute(&mut *new)
            .await?;
        }
    }
    // Keep counting from where the old board stopped, so devices miss nothing.
    sqlx::query("SELECT setval(pg_get_serial_sequence('records', 'seq'), greatest($1, 1), $1 > 0)")
        .bind(after)
        .execute(&mut *new)
        .await?;
    let was: Moved = sqlx::query_as(FINGERPRINT).fetch_one(&mut *old).await?;
    let is: Moved = sqlx::query_as(FINGERPRINT).fetch_one(&mut *new).await?;
    if was != is {
        return Err("the copy does not match the original; nothing was kept".into());
    }
    new.commit().await?;
    Ok(())
}
