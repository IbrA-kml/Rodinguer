-- ============================================================================
-- Migration 003: TigerData Time-Series Hypertables
-- Partitions high-volume telemetry, AI tire inspections, and Auth0 audit logs.
-- Docs: https://mlh.link/tigerdata-tutorials
-- ============================================================================

-- 1. Tire Inspections Hypertable (Compatible with backend/app/schemas/tire.py)
CREATE TABLE IF NOT EXISTS tire_inspections (
    inspected_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    inspection_id       UUID NOT NULL DEFAULT gen_random_uuid(),
    workshop_id         UUID REFERENCES workshops(id) ON DELETE SET NULL,
    work_order_id       UUID REFERENCES work_orders(id) ON DELETE SET NULL,
    vehicle_id          UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    tire_id             UUID REFERENCES tires(id) ON DELETE SET NULL,
    mechanic_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    position            tire_position NOT NULL,

    -- Tread measurements (mm)
    inner_mm            DOUBLE PRECISION CHECK (inner_mm IS NULL OR inner_mm >= 0),
    center_mm           DOUBLE PRECISION CHECK (center_mm IS NULL OR center_mm >= 0),
    outer_mm            DOUBLE PRECISION CHECK (outer_mm IS NULL OR outer_mm >= 0),
    min_tread_mm        DOUBLE PRECISION GENERATED ALWAYS AS (
        LEAST(
            COALESCE(inner_mm, 999),
            COALESCE(center_mm, 999),
            COALESCE(outer_mm, 999)
        )
    ) STORED,
    tread_method        tread_method NOT NULL DEFAULT 'not_measured',
    grooves_detected    SMALLINT,

    -- Sidewall OCR / AI metadata
    detected_size       TEXT,
    detected_brand      TEXT,
    detected_dot        TEXT,
    sidewall_confidence DOUBLE PRECISION CHECK (sidewall_confidence IS NULL OR (sidewall_confidence >= 0 AND sidewall_confidence <= 1)),
    requires_review     BOOLEAN NOT NULL DEFAULT TRUE,
    review_reasons      TEXT[] NOT NULL DEFAULT '{}',
    processing_ms       INTEGER,
    model_versions      JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_ai_payload      JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- Health classification for 3D Three.js viewer (green >= 3.0mm, amber 1.6-3.0mm, red < 1.6mm)
    health_status       TEXT NOT NULL DEFAULT 'unknown' CHECK (health_status IN ('optimal', 'warning', 'critical', 'unknown')),
    PRIMARY KEY (inspected_at, inspection_id)
);

SELECT create_hypertable(
    'tire_inspections',
    by_range('inspected_at', INTERVAL '7 days'),
    if_not_exists => TRUE
);

CREATE INDEX IF NOT EXISTS idx_tire_inspections_vehicle_pos
    ON tire_inspections (vehicle_id, position, inspected_at DESC);
CREATE INDEX IF NOT EXISTS idx_tire_inspections_workshop
    ON tire_inspections (workshop_id, inspected_at DESC);
CREATE INDEX IF NOT EXISTS idx_tire_inspections_review
    ON tire_inspections (requires_review, inspected_at DESC)
    WHERE requires_review = TRUE;

-- 2. Auth0 Security & Login Audit Events Hypertable
CREATE TABLE IF NOT EXISTS auth_audit_events (
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_id        UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    auth0_sub       TEXT,
    user_role       user_role,
    event_type      auth_event_type NOT NULL,
    platform        client_platform NOT NULL DEFAULT 'web',
    ip_address      INET,
    user_agent      TEXT,
    scopes          TEXT[] NOT NULL DEFAULT '{}',
    details         JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (occurred_at, event_id)
);

SELECT create_hypertable(
    'auth_audit_events',
    by_range('occurred_at', INTERVAL '7 days'),
    if_not_exists => TRUE
);

CREATE INDEX IF NOT EXISTS idx_auth_audit_user
    ON auth_audit_events (auth0_sub, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_role_event
    ON auth_audit_events (user_role, event_type, occurred_at DESC);

-- 3. Auth0 for AI Agents Telemetry & CIBA Approval Log Hypertable
CREATE TABLE IF NOT EXISTS ai_agent_telemetry (
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    trace_id            UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
    auth0_sub           TEXT NOT NULL,
    acting_role         user_role NOT NULL,
    agent_name          TEXT NOT NULL,           -- e.g. 'rodi-tire-advisor'
    tool_name           TEXT NOT NULL,           -- e.g. 'query_vehicle_tires', 'request_replacement_quote'
    delegated_scopes    TEXT[] NOT NULL DEFAULT '{}',
    requires_ciba       BOOLEAN NOT NULL DEFAULT FALSE,
    ciba_status         TEXT CHECK (ciba_status IN ('not_required', 'pending', 'approved', 'rejected', 'expired')),
    allowed             BOOLEAN NOT NULL DEFAULT TRUE,
    latency_ms          INTEGER,
    tokens_used         INTEGER,
    request_summary     JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (recorded_at, trace_id)
);

SELECT create_hypertable(
    'ai_agent_telemetry',
    by_range('recorded_at', INTERVAL '7 days'),
    if_not_exists => TRUE
);

CREATE INDEX IF NOT EXISTS idx_ai_telemetry_role_tool
    ON ai_agent_telemetry (acting_role, tool_name, recorded_at DESC);

-- 4. Columnar Compression Policies (TigerData best practice for older chunks)
ALTER TABLE tire_inspections SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'vehicle_id, position',
    timescaledb.compress_orderby = 'inspected_at DESC'
);
SELECT add_compression_policy('tire_inspections', INTERVAL '30 days', if_not_exists => TRUE);

ALTER TABLE auth_audit_events SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'user_role, platform',
    timescaledb.compress_orderby = 'occurred_at DESC'
);
SELECT add_compression_policy('auth_audit_events', INTERVAL '14 days', if_not_exists => TRUE);

ALTER TABLE ai_agent_telemetry SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'agent_name, acting_role',
    timescaledb.compress_orderby = 'recorded_at DESC'
);
SELECT add_compression_policy('ai_agent_telemetry', INTERVAL '14 days', if_not_exists => TRUE);
