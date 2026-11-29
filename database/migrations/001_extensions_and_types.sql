-- ============================================================================
-- Migration 001: TigerData Extensions & Domain Types
-- Stack: TigerData (PostgreSQL + TimescaleDB + TimescaleDB Toolkit)
-- Docs:  https://mlh.link/tigerdata-quickstart
--        https://mlh.link/tigerdata-toolkit
-- ============================================================================

-- Core extensions available in Tiger Cloud & timescale/timescaledb-ha
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS timescaledb_toolkit;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Application RBAC roles (aligned 1:1 with Auth0 Roles)
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('cliente', 'mecanico', 'admin');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Tire mounting positions (aligned with backend/app/schemas/tire.py)
DO $$ BEGIN
    CREATE TYPE tire_position AS ENUM (
        'front_left',
        'front_right',
        'rear_left',
        'rear_right',
        'spare'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Tread measurement method (aligned with TreadMethod in backend/app/schemas/tire.py)
DO $$ BEGIN
    CREATE TYPE tread_method AS ENUM (
        'not_measured',
        'manual_gauge',
        'interval_classifier',
        'calibrated_geometry'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Workshop order status
DO $$ BEGIN
    CREATE TYPE work_order_status AS ENUM (
        'scheduled',
        'in_inspection',
        'waiting_client_approval',
        'in_service',
        'completed',
        'cancelled'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Auth0 audit event categories
DO $$ BEGIN
    CREATE TYPE auth_event_type AS ENUM (
        'login_success',
        'login_failed',
        'logout',
        'role_synced',
        'role_updated',
        'access_denied',
        'ai_token_delegated',
        'ai_ciba_approved',
        'ai_ciba_rejected'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Client platform enum
DO $$ BEGIN
    CREATE TYPE client_platform AS ENUM ('web', 'ios', 'android', 'api', 'ai_agent');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
