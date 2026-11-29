-- ============================================================================
-- Migration 004: TimescaleDB Toolkit Hyperfunctions & Continuous Aggregates
-- Docs: https://mlh.link/tigerdata-toolkit
-- ============================================================================

-- 1. Continuous Aggregate: Daily Workshop Tire Inspection Stats (with Toolkit hyperfunctions)
CREATE MATERIALIZED VIEW IF NOT EXISTS daily_workshop_inspections
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 day', inspected_at)                      AS bucket,
    workshop_id,
    COUNT(*)                                                AS total_inspections,
    COUNT(*) FILTER (WHERE requires_review)                 AS pending_reviews,
    COUNT(*) FILTER (WHERE health_status = 'critical')      AS critical_tires,
    COUNT(*) FILTER (WHERE health_status = 'warning')       AS warning_tires,
    COUNT(*) FILTER (WHERE health_status = 'optimal')       AS optimal_tires,
    stats_agg(min_tread_mm) FILTER (WHERE min_tread_mm < 999) AS tread_stats,
    percentile_agg(processing_ms::DOUBLE PRECISION)
        FILTER (WHERE processing_ms IS NOT NULL)            AS latency_pct
FROM tire_inspections
GROUP BY bucket, workshop_id
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
    'daily_workshop_inspections',
    start_offset => INTERVAL '30 days',
    end_offset   => INTERVAL '5 minutes',
    schedule_interval => INTERVAL '15 minutes',
    if_not_exists => TRUE
);

-- 2. Continuous Aggregate: Hourly Auth0 Activity by Role & Platform
CREATE MATERIALIZED VIEW IF NOT EXISTS hourly_auth_activity
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', occurred_at) AS bucket,
    user_role,
    platform,
    event_type,
    COUNT(*)                           AS event_count
FROM auth_audit_events
GROUP BY bucket, user_role, platform, event_type
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
    'hourly_auth_activity',
    start_offset => INTERVAL '7 days',
    end_offset   => INTERVAL '1 minute',
    schedule_interval => INTERVAL '5 minutes',
    if_not_exists => TRUE
);

-- 3. Convenience View: Latest 4-Tire Snapshot per Vehicle (feeds React Three.js 3D Viewer)
CREATE OR REPLACE VIEW v_vehicle_latest_tire_health AS
SELECT DISTINCT ON (ti.vehicle_id, ti.position)
    ti.vehicle_id,
    v.license_plate,
    v.make,
    v.model,
    v.owner_id,
    ti.position,
    ti.inspected_at,
    ti.inner_mm,
    ti.center_mm,
    ti.outer_mm,
    CASE WHEN ti.min_tread_mm < 999 THEN ti.min_tread_mm ELSE NULL END AS min_tread_mm,
    ti.tread_method,
    ti.detected_brand,
    ti.detected_size,
    ti.detected_dot,
    ti.sidewall_confidence,
    ti.requires_review,
    ti.health_status
FROM tire_inspections ti
JOIN vehicles v ON v.id = ti.vehicle_id
ORDER BY ti.vehicle_id, ti.position, ti.inspected_at DESC;

-- 4. Toolkit Function: Time-Weighted Average Tread Depth & Wear Trend
CREATE OR REPLACE FUNCTION get_vehicle_tire_toolkit_summary(p_vehicle_id UUID)
RETURNS TABLE (
    tire_pos            tire_position,
    inspection_count    BIGINT,
    latest_mm           DOUBLE PRECISION,
    tw_avg_mm           DOUBLE PRECISION,
    min_observed_mm     DOUBLE PRECISION,
    max_observed_mm     DOUBLE PRECISION,
    last_inspected_at   TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        ti.position AS tire_pos,
        COUNT(*) AS inspection_count,
        last(ti.min_tread_mm, ti.inspected_at) AS latest_mm,
        average(time_weight('Linear', ti.inspected_at, ti.min_tread_mm)) AS tw_avg_mm,
        MIN(ti.min_tread_mm) AS min_observed_mm,
        MAX(ti.min_tread_mm) AS max_observed_mm,
        MAX(ti.inspected_at) AS last_inspected_at
    FROM tire_inspections ti
    WHERE ti.vehicle_id = p_vehicle_id
      AND ti.min_tread_mm < 999
    GROUP BY ti.position
    ORDER BY ti.position;
END;
$$ LANGUAGE plpgsql STABLE;
