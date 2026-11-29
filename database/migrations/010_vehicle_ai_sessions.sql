-- 010 · One AI inspection session per vehicle.
-- Photos the client uploads in the portal and what the mechanic captures in the panel go
-- to the same AI session (FastAPI /demo), so both see one inspection. The AI writes that
-- session to ai_inspection_reports (vehicle_label = licence plate).

CREATE TABLE IF NOT EXISTS vehicle_ai_sessions (
    vehicle_id   UUID PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
    session_id   TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_ai_sessions_session ON vehicle_ai_sessions (session_id);
