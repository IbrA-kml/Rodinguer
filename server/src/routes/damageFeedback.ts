import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/roles.js';
import { pool } from '../db/tigerdata.js';
import { findAccessibleVehicle, resolveDbUserId } from '../db/ownership.js';

/**
 * Feedback sobre los daños detectados: el cliente reporta daños que la IA no vio
 * y cliente y taller aceptan/refutan cada detección.
 */
export const damageFeedbackRouter = Router();

const reportSchema = z.object({
  zona: z.string().regex(/^[a-z_]{2,40}$/),
  u: z.number().min(0).max(1),
  v: z.number().min(0).max(1),
  descripcion: z.string().trim().min(1).max(300),
  severidad: z.enum(['alta', 'media', 'baja']).optional(),
});

const verdictSchema = z.object({
  dano_key: z.string().min(1).max(120),
  verdict: z.enum(['accepta', 'refuta']).nullable(),
  comment: z.string().max(300).optional(),
});

const notFound = { error: 'vehicle_not_found', message: 'Ese vehículo no existe o no es tuyo.' };
/**
 * Un cop el taller ha aprovat l'informe de la revisió en curs (la sessió de IA del vehicle),
 * els danys queden tancats: ni el client ni el taller els poden canviar.
 */
async function isLocked(vehicleId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM vehicle_ai_sessions s JOIN ai_inspection_reports r ON r.session_id = s.session_id
      WHERE s.vehicle_id = $1 AND r.approved_at IS NOT NULL`,
    [vehicleId]
  );
  return rows.length > 0;
}
const lockedError = { error: 'locked', message: 'La revisió ja està tancada: els danys no es poden modificar.' };

const dbError = (res: import('express').Response, err: unknown) =>
  res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });

damageFeedbackRouter.get('/:id/damage-feedback', requireAuth, async (req, res) => {
  try {
    const vehicle = await findAccessibleVehicle(req.authUser!, String(req.params.id));
    if (!vehicle) {
      res.status(404).json(notFound);
      return;
    }
    const reports = await pool.query(
      `SELECT id, zona, u, v, descripcion, severidad, author_name, author_role, created_at
         FROM vehicle_damage_reports
        WHERE vehicle_id = $1 AND deleted_at IS NULL
        ORDER BY created_at ASC, id ASC`,
      [vehicle.id]
    );
    const verdicts = await pool.query(
      `SELECT dano_key, side, verdict, author_name, comment, updated_at
         FROM vehicle_damage_verdicts WHERE vehicle_id = $1 ORDER BY updated_at ASC`,
      [vehicle.id]
    );
    res.json({ reports: reports.rows, verdicts: verdicts.rows, locked: await isLocked(vehicle.id) });
  } catch (err) {
    dbError(res, err);
  }
});

damageFeedbackRouter.post('/:id/damage-reports', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_report', fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const b = parsed.data;
  try {
    const vehicle = await findAccessibleVehicle(user, String(req.params.id));
    if (!vehicle) {
      res.status(404).json(notFound);
      return;
    }
    if (await isLocked(vehicle.id)) {
      res.status(409).json(lockedError);
      return;
    }
    const userId = await resolveDbUserId(user);
    const { rows } = await pool.query(
      `INSERT INTO vehicle_damage_reports
         (vehicle_id, author_user_id, author_role, author_name, zona, u, v, descripcion, severidad)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, zona, u, v, descripcion, severidad, author_name, author_role, created_at`,
      [vehicle.id, userId, user.role, user.name, b.zona, b.u, b.v, b.descripcion, b.severidad ?? 'media']
    );
    res.status(201).json({ report: rows[0] });
  } catch (err) {
    dbError(res, err);
  }
});

damageFeedbackRouter.delete('/:id/damage-reports/:reportId', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const reportId = String(req.params.reportId);
  const notFoundReport = { error: 'report_not_found', message: 'Ese reporte no existe.' };
  try {
    const vehicle = await findAccessibleVehicle(user, String(req.params.id));
    if (!vehicle) {
      res.status(404).json(notFound);
      return;
    }
    if (await isLocked(vehicle.id)) {
      res.status(409).json(lockedError);
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reportId)) {
      res.status(404).json(notFoundReport);
      return;
    }
    const privileged = user.role === 'mecanico' || user.role === 'admin';
    const userId = privileged ? null : await resolveDbUserId(user);
    const { rowCount } = await pool.query(
      `UPDATE vehicle_damage_reports SET deleted_at = now()
        WHERE id = $1 AND vehicle_id = $2 AND deleted_at IS NULL
          AND ($3::boolean OR author_user_id = $4)`,
      [reportId, vehicle.id, privileged, userId]
    );
    if (!rowCount) {
      res.status(404).json(notFoundReport);
      return;
    }
    await pool.query('DELETE FROM vehicle_damage_verdicts WHERE vehicle_id = $1 AND dano_key = $2', [
      vehicle.id,
      `client:${reportId}`,
    ]);
    res.json({ ok: true });
  } catch (err) {
    dbError(res, err);
  }
});

damageFeedbackRouter.put('/:id/damage-verdicts', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const parsed = verdictSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_verdict', fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const b = parsed.data;
  const side = user.role === 'cliente' ? 'cliente' : 'taller';
  try {
    const vehicle = await findAccessibleVehicle(user, String(req.params.id));
    if (!vehicle) {
      res.status(404).json(notFound);
      return;
    }
    if (await isLocked(vehicle.id)) {
      res.status(409).json(lockedError);
      return;
    }
    if (b.verdict === null) {
      await pool.query('DELETE FROM vehicle_damage_verdicts WHERE vehicle_id = $1 AND dano_key = $2 AND side = $3', [
        vehicle.id,
        b.dano_key,
        side,
      ]);
      res.json({ verdict: null });
      return;
    }
    const userId = await resolveDbUserId(user);
    const { rows } = await pool.query(
      `INSERT INTO vehicle_damage_verdicts (vehicle_id, dano_key, side, verdict, author_user_id, author_name, comment)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (vehicle_id, dano_key, side) DO UPDATE
         SET verdict = EXCLUDED.verdict, author_user_id = EXCLUDED.author_user_id,
             author_name = EXCLUDED.author_name, comment = EXCLUDED.comment, updated_at = now()
       RETURNING dano_key, side, verdict, author_name, comment, updated_at`,
      [vehicle.id, b.dano_key, side, b.verdict, userId, user.name, b.comment ?? null]
    );
    res.json({ verdict: rows[0] });
  } catch (err) {
    dbError(res, err);
  }
});
