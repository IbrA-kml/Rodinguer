import { Router } from 'express';
import { requireAuth } from '../auth/roles.js';
import { pool } from '../db/tigerdata.js';

/**
 * AI inspection results, written straight to Tiger Data by the AI backend
 * (backend/app/storage/tigerdata.py, table ai_inspection_reports, migration 007).
 * One JSON per inspection session: contract "rodi.inspection/v1".
 *
 * Mecánico / admin see every inspection; a cliente only the ones whose client_email
 * is their Auth0 email (the client section assigns them).
 */
export const inspectionsRouter = Router();

function scope(req: Parameters<typeof requireAuth>[0]): { where: string; params: unknown[] } {
  const user = req.authUser!;
  if (user.role === 'cliente') return { where: 'WHERE lower(client_email) = lower($1)', params: [user.email || '-'] };
  return { where: '', params: [] };
}

/** GET /api/inspections — newest first, with the report JSON (limit 50). */
inspectionsRouter.get('/', requireAuth, async (req, res) => {
  const { where, params } = scope(req);
  try {
    const { rows } = await pool.query(
      `SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report
         FROM ai_inspection_reports ${where}
        ORDER BY updated_at DESC
        LIMIT 50`,
      params
    );
    res.json({ inspections: rows });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

/** GET /api/inspections/:session — one report + its AI events (time series). */
inspectionsRouter.get('/:session', requireAuth, async (req, res) => {
  const { where, params } = scope(req);
  const session = String(req.params.session);
  try {
    const cond = where ? `${where} AND session_id = $2` : 'WHERE session_id = $1';
    const { rows } = await pool.query(
      `SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report
         FROM ai_inspection_reports ${cond}`,
      [...params, session]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const events = await pool.query(
      `SELECT recorded_at, tire_position, kind, model_version
         FROM ai_result_events WHERE session_id = $1 ORDER BY recorded_at DESC LIMIT 200`,
      [session]
    );
    res.json({ inspection: rows[0], events: events.rows });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});
