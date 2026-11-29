import pg from 'pg';
import { config } from '../config.js';
import type { UserRole } from '../auth/roles.js';

const useSsl =
  config.tigerDataSsl ||
  config.tigerDataUrl.includes('sslmode=require') ||
  config.tigerDataUrl.includes('timescale.com') ||
  config.tigerDataUrl.includes('tigerdata.com');

export const pool = new pg.Pool({
  connectionString: config.tigerDataUrl,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
});

/**
 * Executes a callback inside a PostgreSQL transaction with TigerData Row-Level
 * Security (RLS) session variables bound to the authenticated Auth0 identity.
 */
export async function withUserContext<T>(
  auth0Sub: string,
  role: UserRole,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_auth0_sub', $1, true)", [auth0Sub]);
    await client.query("SELECT set_config('app.current_role', $1, true)", [role]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function checkTigerDataHealth(): Promise<{
  connected: boolean;
  extensions: string[];
  error?: string;
}> {
  try {
    const { rows } = await pool.query<{ extname: string }>(`
      SELECT extname FROM pg_extension
      WHERE extname IN ('timescaledb', 'timescaledb_toolkit')
      ORDER BY extname
    `);
    return {
      connected: true,
      extensions: rows.map((r) => r.extname),
    };
  } catch (err) {
    return {
      connected: false,
      extensions: [],
      error: err instanceof Error ? err.message : 'Unknown database error',
    };
  }
}
