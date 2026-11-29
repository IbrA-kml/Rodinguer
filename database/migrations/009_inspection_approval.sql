-- 009 · The client report exists only after the mechanic's OK.
-- The mechanic reviews tyres and damages in the panel (confirms or discards each damage)
-- and approves the inspection: a frozen copy of what was approved (approved_report) is kept
-- with who and when. The client portal shows only approved inspections, matched to the
-- client's vehicles by licence plate (vehicles.owner_id) or by client_email.

ALTER TABLE ai_inspection_reports
    ADD COLUMN IF NOT EXISTS approved_at      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS approved_by_sub  TEXT,
    ADD COLUMN IF NOT EXISTS approved_by_name TEXT,
    ADD COLUMN IF NOT EXISTS approved_report  JSONB;

CREATE INDEX IF NOT EXISTS idx_ai_reports_approved
    ON ai_inspection_reports (approved_at DESC) WHERE approved_at IS NOT NULL;
