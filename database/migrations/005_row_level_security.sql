-- ============================================================================
-- Migration 005: Row-Level Security (RLS) aligned with Auth0 RBAC & AI Agents
-- The API sets session context per request:
--   SET LOCAL app.current_auth0_sub = '...';
--   SET LOCAL app.current_role      = 'cliente' | 'mecanico' | 'admin';
-- ============================================================================

CREATE OR REPLACE FUNCTION app_current_role() RETURNS TEXT AS $$
    SELECT COALESCE(NULLIF(current_setting('app.current_role', TRUE), ''), 'admin');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_current_auth0_sub() RETURNS TEXT AS $$
    SELECT NULLIF(current_setting('app.current_auth0_sub', TRUE), '');
$$ LANGUAGE sql STABLE;

ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;

-- Vehicles policy:
--   * admin & mecanico can view all vehicles for workshop diagnostics
--   * cliente can ONLY view their own vehicles
DROP POLICY IF EXISTS vehicles_role_select ON vehicles;
CREATE POLICY vehicles_role_select ON vehicles
    FOR SELECT
    USING (
        app_current_role() IN ('admin', 'mecanico')
        OR owner_id IN (
            SELECT id FROM users WHERE auth0_sub = app_current_auth0_sub()
        )
    );

DROP POLICY IF EXISTS vehicles_role_write ON vehicles;
CREATE POLICY vehicles_role_write ON vehicles
    FOR ALL
    USING (
        app_current_role() IN ('admin', 'mecanico')
        OR owner_id IN (
            SELECT id FROM users WHERE auth0_sub = app_current_auth0_sub()
        )
    );

-- Work Orders policy:
--   * admin sees all
--   * mecanico sees workshop orders
--   * cliente sees ONLY their own orders
DROP POLICY IF EXISTS work_orders_role_select ON work_orders;
CREATE POLICY work_orders_role_select ON work_orders
    FOR SELECT
    USING (
        app_current_role() IN ('admin', 'mecanico')
        OR client_id IN (
            SELECT id FROM users WHERE auth0_sub = app_current_auth0_sub()
        )
    );
