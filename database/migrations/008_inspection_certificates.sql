-- 008 · Inspection certificates on Solana.
-- Every certification stores the SHA-256 of the inspection JSON (ai_inspection_reports.report
-- without its "updated" timestamp, canonical key order) and the Solana transaction that
-- published it with the Memo program ("rodi:v1:<session>:<sha256>"). Anyone can later
-- recompute the hash and check it against the chain: the report was not changed.

CREATE TABLE IF NOT EXISTS inspection_certificates (
    certified_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    certificate_id    UUID NOT NULL DEFAULT gen_random_uuid(),
    session_id        TEXT NOT NULL,
    report_sha256     TEXT NOT NULL,
    network           TEXT NOT NULL,           -- devnet | testnet | mainnet-beta
    tx_signature      TEXT NOT NULL,
    signer_pubkey     TEXT NOT NULL,
    memo              TEXT NOT NULL,
    certified_by_sub  TEXT,
    PRIMARY KEY (certificate_id)
);

CREATE INDEX IF NOT EXISTS idx_cert_session ON inspection_certificates (session_id, certified_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cert_signature ON inspection_certificates (tx_signature);
