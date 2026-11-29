-- ============================================================================
-- Migration 006: 360-Degree Video Capture & AI Processing Queue (TigerData)
-- Aligned with ia360/CONTRATO.md (`ficha.json` output from `rodi_damage`)
-- ============================================================================

DO $$ BEGIN
    CREATE TYPE video_job_status AS ENUM (
        'uploaded',
        'queued',
        'processing',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS video_360_jobs (
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    job_id              UUID NOT NULL DEFAULT gen_random_uuid(),
    vehicle_id          UUID REFERENCES vehicles(id) ON DELETE SET NULL,
    work_order_id       UUID REFERENCES work_orders(id) ON DELETE SET NULL,
    uploaded_by_sub     TEXT NOT NULL,
    uploader_role       user_role NOT NULL DEFAULT 'cliente',
    license_plate       TEXT,
    source_platform     client_platform NOT NULL DEFAULT 'web',
    capture_mode        TEXT NOT NULL DEFAULT 'upload_file'
                            CHECK (capture_mode IN ('record_360', 'upload_file')),

    -- Raw video file metadata (local disk or future S3/GCS URI)
    original_filename   TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    file_size_bytes     BIGINT NOT NULL CHECK (file_size_bytes >= 0),
    duration_seconds    DOUBLE PRECISION,
    storage_path        TEXT NOT NULL,

    -- Future 360 AI worker pipeline state (rodi_damage -> ficha.json)
    status              video_job_status NOT NULL DEFAULT 'queued',
    ai_ficha            JSONB,
    ai_evidences_dir    TEXT,
    ai_error            TEXT,
    processing_ms       INTEGER,
    completed_at        TIMESTAMPTZ,

    PRIMARY KEY (created_at, job_id)
);

SELECT create_hypertable(
    'video_360_jobs',
    by_range('created_at', INTERVAL '7 days'),
    if_not_exists => TRUE
);

CREATE INDEX IF NOT EXISTS idx_video_360_jobs_status
    ON video_360_jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_360_jobs_uploader
    ON video_360_jobs (uploaded_by_sub, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_360_jobs_job_id
    ON video_360_jobs (job_id);

-- Row-Level Security aligned with Auth0 roles
ALTER TABLE video_360_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS video_360_jobs_role_select ON video_360_jobs;
CREATE POLICY video_360_jobs_role_select ON video_360_jobs
    FOR SELECT
    USING (
        app_current_role() IN ('admin', 'mecanico')
        OR uploaded_by_sub = app_current_auth0_sub()
    );

DROP POLICY IF EXISTS video_360_jobs_role_insert ON video_360_jobs;
CREATE POLICY video_360_jobs_role_insert ON video_360_jobs
    FOR INSERT
    WITH CHECK (
        app_current_role() IN ('admin', 'mecanico')
        OR uploaded_by_sub = app_current_auth0_sub()
    );
