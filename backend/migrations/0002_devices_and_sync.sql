-- Day 2: devices (login), one-time pairing codes, and a sync cursor.

-- Server-assigned order for sync ("give me everything after N").
ALTER TABLE records ADD COLUMN seq BIGSERIAL;
CREATE UNIQUE INDEX records_seq ON records (seq);

-- A device logs in with a random 256-bit token; only its SHA-256 is stored.
CREATE TABLE devices (
    id          UUID        PRIMARY KEY,
    name        TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    token_hash  BYTEA       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at  TIMESTAMPTZ
);

-- One-time codes to pair a new device (5 minutes, single use).
CREATE TABLE pairing_codes (
    code_hash   BYTEA       PRIMARY KEY CHECK (octet_length(code_hash) = 32),
    created_by  UUID        NOT NULL REFERENCES devices (id),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ
);
