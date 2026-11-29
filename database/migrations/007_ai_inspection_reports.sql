-- 007 · Results of the Rodi AIs, written straight from the AI backend (FastAPI demo).
--
-- ai_inspection_reports: one row per inspection session with the WHOLE result as one
--   JSON document (contract "rodi.inspection/v1", see database/README.md): vehicle,
--   the 4 tires (sidewall: size, load/speed, brand, DOT; tread depth: coin per zone)
--   and the 360 damage sheets. The AI backend upserts it every time it saves a result;
--   the web reads it through the API (/api/inspections).
-- ai_result_events: hypertable with every single AI output as it happens (sidewall read,
--   coin measured, 360 video done), for history and analytics.

CREATE TABLE IF NOT EXISTS ai_inspection_reports (
    session_id      TEXT PRIMARY KEY,
    license_plate   TEXT,
    vehicle_label   TEXT,
    -- owner of the car, to show the report in the client section (filled later)
    client_email    TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source          TEXT NOT NULL DEFAULT 'rodi-ai',
    schema_version  TEXT NOT NULL DEFAULT 'rodi.inspection/v1',
    report          JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_reports_updated ON ai_inspection_reports (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_reports_plate ON ai_inspection_reports (license_plate);
CREATE INDEX IF NOT EXISTS idx_ai_reports_client ON ai_inspection_reports (lower(client_email));

CREATE TABLE IF NOT EXISTS ai_result_events (
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_id        UUID NOT NULL DEFAULT gen_random_uuid(),
    session_id      TEXT NOT NULL,
    tire_position   TEXT,
    kind            TEXT NOT NULL,   -- sidewall | coin | damage_360 | truth | ...
    model_version   TEXT,
    payload         JSONB NOT NULL,
    PRIMARY KEY (recorded_at, event_id)
);

SELECT create_hypertable('ai_result_events', 'recorded_at',
                         chunk_time_interval => INTERVAL '7 days', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_ai_events_session ON ai_result_events (session_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_events_kind ON ai_result_events (kind, recorded_at DESC);
