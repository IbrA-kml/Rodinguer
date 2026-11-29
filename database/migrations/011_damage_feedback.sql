-- 011: feedback sobre los daños detectados por la IA (aditiva).
-- (a) el cliente reporta daños que la IA no ha visto; (b) cliente y taller aceptan/refutan cada detección.

CREATE TABLE IF NOT EXISTS vehicle_damage_reports (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  author_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author_role    user_role NOT NULL,
  author_name    text,
  zona           text NOT NULL,
  u              real NOT NULL CHECK (u >= 0 AND u <= 1),
  v              real NOT NULL CHECK (v >= 0 AND v <= 1),
  descripcion    text NOT NULL CHECK (char_length(descripcion) BETWEEN 1 AND 300),
  severidad      text NOT NULL DEFAULT 'media' CHECK (severidad IN ('alta', 'media', 'baja')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

CREATE INDEX IF NOT EXISTS idx_vehicle_damage_reports_vehicle
  ON vehicle_damage_reports (vehicle_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS vehicle_damage_verdicts (
  vehicle_id     uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  dano_key       text NOT NULL CHECK (char_length(dano_key) BETWEEN 1 AND 120),
  side           text NOT NULL CHECK (side IN ('cliente', 'taller')),
  verdict        text NOT NULL CHECK (verdict IN ('accepta', 'refuta')),
  author_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author_name    text,
  comment        text CHECK (comment IS NULL OR char_length(comment) <= 300),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vehicle_id, dano_key, side)
);
