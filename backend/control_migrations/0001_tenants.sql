-- The control database: which boards exist and where each one's own database is.
-- It holds no records and no keys.

CREATE TABLE tenants (
    id               UUID        PRIMARY KEY,
    -- The address (<name>.<root>). The unique rule here decides who gets a name.
    name             TEXT        NOT NULL UNIQUE
                     CHECK (name ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$' AND length(name) BETWEEN 3 AND 30),
    -- Made from the id, never from the name.
    db_name          TEXT        NOT NULL UNIQUE,
    -- host or host:port of another database server; NULL = the same server as this database.
    db_host          TEXT,
    status           TEXT        NOT NULL CHECK (status IN ('creating', 'active', 'suspended')),
    can_invite       BOOLEAN     NOT NULL DEFAULT false,
    -- The board that invited this one; NULL only for the owner's first board.
    invited_by       UUID        REFERENCES tenants (id),
    -- One-time code that registers the board's first device; cleared once used.
    start_hash       BYTEA       CHECK (octet_length(start_hash) = 32),
    start_expires_at TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only one first board.
CREATE UNIQUE INDEX tenants_one_first_board ON tenants ((true)) WHERE invited_by IS NULL;

CREATE TABLE invites (
    code_hash   BYTEA       PRIMARY KEY CHECK (octet_length(code_hash) = 32),
    created_by  UUID        NOT NULL REFERENCES tenants (id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    -- The board made with it (the invite is given back if making the board fails).
    board       UUID
);
CREATE INDEX invites_open ON invites (created_by) WHERE used_at IS NULL;
