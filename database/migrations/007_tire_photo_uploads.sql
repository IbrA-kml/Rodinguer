-- ============================================================================
-- Migration 007: Tire Photo Capture & AI Processing Queue (TigerData)
-- Supports Sidewall OCR (/tires/sidewall) & 1 EUR Coin Tread Depth (/tires/tread/coin)
-- Accessible to all 3 Auth0 roles: cliente, mecanico, admin (with RLS isolation)
-- ============================================================================

CREATE TABLE IF NOT EXISTS tire_photo_jobs (
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    photo_id            UUID NOT NULL DEFAULT gen_random_uuid(),
    vehicle_id          UUID REFERENCES vehicles(id) ON DELETE SET NULL,
    uploaded_by_sub     TEXT NOT NULL,
    uploader_role       user_role NOT NULL DEFAULT 'cliente',
    license_plate       TEXT,
    tire_position       tire_position NOT NULL DEFAULT 'front_left',
    photo_kind          TEXT NOT NULL DEFAULT 'sidewall'
                            CHECK (photo_kind IN ('sidewall', 'tread_coin', 'tread_general')),
    tread_zone          TEXT CHECK (tread_zone IS NULL OR tread_zone IN ('inner', 'center', 'outer')),
    source_platform     client_platform NOT NULL DEFAULT 'web',
    capture_mode        TEXT NOT NULL DEFAULT 'upload_file'
                            CHECK (capture_mode IN ('camera_capture', 'upload_file')),

    original_filename   TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    file_size_bytes     BIGINT NOT NULL CHECK (file_size_bytes >= 0),
    storage_path        TEXT NOT NULL,

    -- Future Tire AI worker result (SidewallResult / CoinZoneResult)
    status              video_job_status NOT NULL DEFAULT 'queued',
    ai_result           JSONB,
    ai_error            TEXT,
    processing_ms       INTEGER,
    completed_at        TIMESTAMPTZ,

    PRIMARY KEY (created_at, photo_id)
);

SELECT create_hypertable(
    'tire_photo_jobs',
    by_range('created_at', INTERVAL '7 days'),
    if_not_exists => TRUE
);

CREATE INDEX IF NOT EXISTS idx_tire_photo_jobs_status
    ON tire_photo_jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tire_photo_jobs_uploader
    ON tire_photo_jobs (uploaded_by_sub, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tire_photo_jobs_photo_id
    ON tire_photo_jobs (photo_id);

ALTER TABLE tire_photo_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tire_photo_jobs_role_select ON tire_photo_jobs;
CREATE POLICY tire_photo_jobs_role_select ON tire_photo_jobs
    FOR SELECT
    USING (
        app_current_role() IN ('admin', 'mecanico')
        OR uploaded_by_sub = app_current_auth0_sub()
    );

DROP POLICY IF EXISTS tire_photo_jobs_role_insert ON tire_photo_jobs;
CREATE POLICY tire_photo_jobs_role_insert ON tire_photo_jobs
    FOR INSERT
    WITH CHECK (
        app_current_role() IN ('admin', 'mecanico')
        OR uploaded_by_sub = app_current_auth0_sub()
    );
