import type pg from 'pg';
import type { AuthUserContext } from '../auth/roles.js';
import { pool } from './tigerdata.js';

/**
 * La API se conecta como propietaria de las tablas (tsdbadmin), así que las políticas
 * RLS de la migración 005 no se aplican: el aislamiento del cliente se hace aquí,
 * filtrando siempre por el `owner_id` del usuario autenticado.
 */
type Queryable = Pick<pg.Pool, 'query'> | pg.PoolClient;

/** Usuario de la tabla `users` para la sesión. Lo crea si aún no existe (primer login sin /sync). */
export async function resolveDbUserId(user: AuthUserContext, db: Queryable = pool): Promise<string> {
  const bySub = await db.query<{ id: string }>('SELECT id FROM users WHERE auth0_sub = $1', [user.sub]);
  if (bySub.rows[0]) return bySub.rows[0].id;

  // Modo demo: el sub de demo no es el de Auth0, pero el email sí coincide con el sembrado.
  if (user.isDemo && user.email) {
    const byEmail = await db.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [user.email]);
    if (byEmail.rows[0]) return byEmail.rows[0].id;
  }

  const email = user.email || `${user.sub.replace(/[^a-zA-Z0-9]/g, '')}@rodiview.local`;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO users (auth0_sub, email, full_name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (auth0_sub) DO UPDATE SET auth0_sub = EXCLUDED.auth0_sub
     RETURNING id`,
    [user.sub, email, user.name || 'Usuario Rodi', user.role]
  );
  return rows[0].id;
}

export interface VehicleAccess {
  id: string;
  license_plate: string;
  owner_id: string;
}

/**
 * Vehículo si el usuario puede usarlo: el cliente solo los suyos; mecánico y admin, todos.
 * Devuelve null si no existe o no es suyo (la API responde 404 en ambos casos).
 */
export async function findAccessibleVehicle(
  user: AuthUserContext,
  vehicleId: string,
  db: Queryable = pool
): Promise<VehicleAccess | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vehicleId)) return null;
  const { rows } = await db.query<VehicleAccess>(
    'SELECT id, license_plate, owner_id FROM vehicles WHERE id = $1',
    [vehicleId]
  );
  const v = rows[0];
  if (!v) return null;
  if (user.role !== 'cliente') return v;
  const ownerId = await resolveDbUserId(user, db);
  return v.owner_id === ownerId ? v : null;
}
