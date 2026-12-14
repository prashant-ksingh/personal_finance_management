//! Day 1 database rules. Needs a disposable PostgreSQL in TEST_DATABASE_URL;
//! without it each test prints SKIPPED and returns (reported as NOT RUN).

use prfc_server::MIGRATOR;
use sqlx::PgPool;

async fn db() -> Option<PgPool> {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("SKIPPED: TEST_DATABASE_URL not set");
        return None;
    };
    let pool = PgPool::connect(&url)
        .await
        .expect("connect to test database");
    MIGRATOR.run(&pool).await.expect("migrations apply");
    Some(pool)
}

/// A valid-looking envelope: version byte 1 + 24-byte nonce + 16-byte tag.
fn envelope() -> Vec<u8> {
    let mut e = vec![1u8];
    e.extend_from_slice(&[0u8; 40]);
    e
}

#[tokio::test]
async fn records_can_be_added() {
    let Some(pool) = db().await else { return };
    let id = uuid::Uuid::new_v4();
    sqlx::query("INSERT INTO records (id, version, envelope) VALUES ($1, 1, $2)")
        .bind(id)
        .bind(envelope())
        .execute(&pool)
        .await
        .expect("insert");
}

#[tokio::test]
async fn records_can_never_be_changed_or_deleted() {
    let Some(pool) = db().await else { return };
    let id = uuid::Uuid::new_v4();
    sqlx::query("INSERT INTO records (id, version, envelope) VALUES ($1, 1, $2)")
        .bind(id)
        .bind(envelope())
        .execute(&pool)
        .await
        .unwrap();
    let upd = sqlx::query("UPDATE records SET envelope = $2 WHERE id = $1")
        .bind(id)
        .bind(envelope())
        .execute(&pool)
        .await;
    assert!(upd.is_err(), "UPDATE must be refused");
    let del = sqlx::query("DELETE FROM records WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await;
    assert!(del.is_err(), "DELETE must be refused");
}

#[tokio::test]
async fn the_same_id_and_version_cannot_be_stored_twice() {
    let Some(pool) = db().await else { return };
    let id = uuid::Uuid::new_v4();
    let ins = || {
        sqlx::query("INSERT INTO records (id, version, envelope) VALUES ($1, 1, $2)")
            .bind(id)
            .bind(envelope())
    };
    ins().execute(&pool).await.unwrap();
    assert!(ins().execute(&pool).await.is_err());
}

#[tokio::test]
async fn data_that_is_not_an_envelope_is_refused() {
    let Some(pool) = db().await else { return };
    for bad in [b"plain text bylaw".to_vec(), vec![2u8; 41], vec![1u8; 10]] {
        let r = sqlx::query("INSERT INTO records (id, version, envelope) VALUES ($1, 1, $2)")
            .bind(uuid::Uuid::new_v4())
            .bind(bad)
            .execute(&pool)
            .await;
        assert!(r.is_err(), "non-envelope data must be refused");
    }
    let r = sqlx::query("INSERT INTO records (id, version, envelope) VALUES ($1, 0, $2)")
        .bind(uuid::Uuid::new_v4())
        .bind(envelope())
        .execute(&pool)
        .await;
    assert!(r.is_err(), "version 0 must be refused");
}
