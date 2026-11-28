-- ============================================================================
-- Migration 002: Core Relational Schema (Workshops, Users, Vehicles, Tires)
-- ============================================================================

-- 1. Rodi Workshops / Service Centers
CREATE TABLE IF NOT EXISTS workshops (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    city            TEXT NOT NULL,
    address         TEXT NOT NULL,
    phone           TEXT,
    timezone        TEXT NOT NULL DEFAULT 'Europe/Madrid',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Application Users (Identity source of truth: Auth0 `sub`)
CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth0_sub       TEXT NOT NULL UNIQUE,
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT NOT NULL,
    avatar_url      TEXT,
    phone           TEXT,
    role            user_role NOT NULL DEFAULT 'cliente',
    workshop_id     UUID REFERENCES workshops(id) ON DELETE SET NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    auth0_metadata  JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_workshop ON users(workshop_id) WHERE workshop_id IS NOT NULL;

-- 3. Client Vehicles
CREATE TABLE IF NOT EXISTS vehicles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    license_plate   TEXT NOT NULL UNIQUE,
    vin             TEXT UNIQUE,
    make            TEXT NOT NULL,
    model           TEXT NOT NULL,
    year            SMALLINT CHECK (year BETWEEN 1950 AND 2100),
    vehicle_type    TEXT NOT NULL DEFAULT 'turismo',
    odometer_km     INTEGER DEFAULT 0 CHECK (odometer_km >= 0),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_owner ON vehicles(owner_id);

-- 4. Currently Mounted Tires per Vehicle & Position
CREATE TABLE IF NOT EXISTS tires (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    position        tire_position NOT NULL,
    brand           TEXT,
    model           TEXT,
    size_text       TEXT,               -- e.g. "225/45ZR17 94W XL"
    width_mm        SMALLINT,
    aspect_ratio    SMALLINT,
    construction    TEXT,               -- e.g. "R", "ZR"
    rim_inches      NUMERIC(4, 1),
    load_index      SMALLINT,
    speed_rating    TEXT,
    dot_raw         TEXT,
    dot_week        SMALLINT CHECK (dot_week BETWEEN 1 AND 53),
    dot_year        SMALLINT CHECK (dot_year BETWEEN 1990 AND 2100),
    flags           TEXT[] NOT NULL DEFAULT '{}',
    mounted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_current      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_vehicle_current_tire UNIQUE (vehicle_id, position, is_current)
);

CREATE INDEX IF NOT EXISTS idx_tires_vehicle ON tires(vehicle_id);

-- 5. Workshop Orders (Links Client, Assigned Mechanic, Vehicle & Workshop)
CREATE TABLE IF NOT EXISTS work_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number        TEXT NOT NULL UNIQUE,
    workshop_id         UUID NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
    vehicle_id          UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    client_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    mechanic_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    status              work_order_status NOT NULL DEFAULT 'scheduled',
    notes               TEXT,
    ai_summary          TEXT,
    client_approved_at  TIMESTAMPTZ,
    scheduled_at        TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_orders_client ON work_orders(client_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_mechanic ON work_orders(mechanic_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_workshop_status ON work_orders(workshop_id, status);

-- Attach updated_at triggers
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['workshops', 'users', 'vehicles', 'tires', 'work_orders']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();',
            tbl, tbl
        );
    END LOOP;
END $$;
