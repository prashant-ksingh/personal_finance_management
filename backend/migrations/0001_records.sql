-- PRFC records: encrypted envelopes the server cannot read.
-- No vault column on purpose: the real vault and the decoy vault must look the
-- same here, so devices find their own records by trying to decrypt them.

CREATE TABLE records (
    id          UUID        NOT NULL,
    version     BIGINT      NOT NULL CHECK (version >= 1),
    -- prfc-crypto envelope: version byte 1 | nonce (24) | ciphertext | tag (16)
    envelope    BYTEA       NOT NULL CHECK (octet_length(envelope) >= 41 AND get_byte(envelope, 0) = 1),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (id, version)
);

-- Nothing is ever deleted or changed (DECISION_LOG 8). A change is a new version.
CREATE FUNCTION records_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'records are append-only: % refused', TG_OP;
END;
$$;

CREATE TRIGGER records_no_update_or_delete
    BEFORE UPDATE OR DELETE ON records
    FOR EACH ROW EXECUTE FUNCTION records_append_only();

CREATE TRIGGER records_no_truncate
    BEFORE TRUNCATE ON records
    FOR EACH STATEMENT EXECUTE FUNCTION records_append_only();
