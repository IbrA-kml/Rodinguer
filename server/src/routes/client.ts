import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { sessionForVehicle } from '../ai/bridge.js';
import { pool } from '../db/tigerdata.js';
import { findAccessibleVehicle, resolveDbUserId } from '../db/ownership.js';

/**
 * Portal del cliente: sus vehículos, el vídeo 360° y las fotos de las ruedas de cada uno.
 * Todo se filtra por el dueño autenticado (ver db/ownership.ts: RLS no aplica al
 * propietario de las tablas, que es el usuario con el que se conecta la API).
 */
export const clientRouter = Router();

/** Matrícula española actual (0000-BBB) o antigua provincial (B-1234-XY). Se guarda sin espacios, con guion. */
function normalizePlate(raw: string): string {
  const compact = raw.toUpperCase().replace(/[\s-]/g, '');
  const modern = compact.match(/^(\d{4})([B-DF-HJ-NP-TV-Z]{3})$/);
  if (modern) return `${modern[1]}-${modern[2]}`;
  const old = compact.match(/^([A-Z]{1,2})(\d{4})([A-Z]{1,2})$/);
  if (old) return `${old[1]}-${old[2]}-${old[3]}`;
  return compact;
}

const plateRe = /^(\d{4}-[B-DF-HJ-NP-TV-Z]{3}|[A-Z]{1,2}-\d{4}-[A-Z]{1,2})$/;
const currentYear = new Date().getFullYear();

const vehicleSchema = z.object({
  licensePlate: z
    .string()
    .trim()
    .min(1, 'Escriu la matrícula')
    .transform(normalizePlate)
    .refine((p) => plateRe.test(p), 'Matrícula no vàlida. Exemple: 1234-BCD'),
  make: z.string().trim().min(1, 'Escriu la marca').max(40),
  model: z.string().trim().min(1, 'Escriu el model').max(60),
  year: z
    .number()
    .int()
    .min(1950, 'Any no vàlid')
    .max(currentYear + 1, 'Any no vàlid')
    .nullable()
    .optional(),
  odometerKm: z.number().int().min(0, 'Els km no poden ser negatius').max(2_000_000).nullable().optional(),
  vehicleType: z.enum(['turismo', 'SUV', 'furgoneta', 'moto', 'otro']).default('turismo'),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'El VIN té 17 caràcters (sense I, O ni Q)')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

const VEHICLE_COLUMNS = `
  v.id, v.license_plate, v.vin, v.make, v.model, v.year, v.vehicle_type, v.odometer_km, v.created_at,
  (SELECT row_to_json(j) FROM (
     SELECT job_id, status, created_at, completed_at,
            -- mateix criteri que la demo: «danys» = confiança ≥ 50 % o informe de Rodi; la resta, possibles
            (SELECT COUNT(*)::int FROM jsonb_array_elements(COALESCE(ai_ficha->'danos', '[]'::jsonb)) d
              WHERE d->>'metodo_zona' = 'referencia' OR COALESCE((d->>'confianza')::float, 0) >= 0.5) AS damage_count,
            COALESCE(jsonb_array_length(ai_ficha->'danos'), 0) AS detection_count
       FROM video_360_jobs WHERE vehicle_id = v.id ORDER BY created_at DESC LIMIT 1
   ) j) AS last_video,
  (SELECT COUNT(*)::int FROM tire_photo_jobs WHERE vehicle_id = v.id) AS photo_count,
  (SELECT COUNT(DISTINCT tire_position)::int FROM tire_photo_jobs WHERE vehicle_id = v.id) AS tires_photographed,
  (SELECT row_to_json(review) FROM (
     SELECT orders.id, orders.order_number, orders.status, orders.created_at,
            (orders.mechanic_id IS NOT NULL) AS assigned
       FROM work_orders orders
      WHERE orders.vehicle_id = v.id AND orders.status NOT IN ('completed', 'cancelled')
      ORDER BY orders.created_at DESC, orders.id DESC
      LIMIT 1
   ) review) AS review,
  (SELECT row_to_json(done) FROM (
     SELECT orders.order_number, orders.completed_at
       FROM work_orders orders
      WHERE orders.vehicle_id = v.id AND orders.status = 'completed'
      ORDER BY orders.completed_at DESC NULLS LAST LIMIT 1
   ) done) AS last_review`;

/** GET /api/client/vehicles — vehículos del usuario (mecánico/admin: los de todos). */
clientRouter.get('/vehicles', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const ownerId = await resolveDbUserId(user);
    const workshopColumns = user.role === 'cliente' ? '' : `,
        (SELECT row_to_json(active_order) FROM (
           SELECT orders.id, orders.order_number, orders.status, orders.created_at,
                  mechanic.full_name AS mechanic, mechanic.auth0_sub AS mechanic_sub,
                  (orders.mechanic_id = $1) AS mine
             FROM work_orders orders
             LEFT JOIN users mechanic ON mechanic.id = orders.mechanic_id
            WHERE orders.vehicle_id = v.id AND orders.status NOT IN ('completed', 'cancelled')
            ORDER BY orders.created_at DESC, orders.id DESC
            LIMIT 1
        ) active_order) AS active_work_order,
        (SELECT row_to_json(last_service) FROM (
           SELECT orders.id, orders.order_number, orders.completed_at, workshop.name AS workshop
             FROM work_orders orders
             JOIN workshops workshop ON workshop.id = orders.workshop_id
            WHERE orders.vehicle_id = v.id AND orders.status = 'completed' AND orders.completed_at IS NOT NULL
            ORDER BY orders.completed_at DESC, orders.id DESC
            LIMIT 1
        ) last_service) AS last_service`;
    // El taller solo ve los vehículos que el cliente ha enviado a revisión (orden abierta).
    const { rows } = await pool.query(
      `SELECT ${VEHICLE_COLUMNS}${workshopColumns} FROM vehicles v
        ${user.role === 'cliente'
          ? 'WHERE v.owner_id = $1'
          : `WHERE EXISTS (SELECT 1 FROM work_orders o
                            WHERE o.vehicle_id = v.id AND o.status NOT IN ('completed', 'cancelled'))`}
        ORDER BY v.created_at DESC`,
      [ownerId]
    );
    res.json({ vehicles: rows });
  } catch (err) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });
  }
});

/** POST /api/client/vehicles/:id/ai-session — sesión de IA del vehículo (la misma que usa el mecánico). */
clientRouter.post('/vehicles/:id/ai-session', requireAuth, async (req, res) => {
  try {
    const vehicle = await findAccessibleVehicle(req.authUser!, String(req.params.id));
    if (!vehicle) {
      res.status(404).json({ error: 'vehicle_not_found', message: 'Aquest vehicle no existeix o no és teu.' });
      return;
    }
    res.json({ session: await sessionForVehicle(vehicle.id, vehicle.license_plate) });
  } catch (err) {
    res.status(503).json({ error: 'ai_session_unavailable', message: (err as Error).message });
  }
});

/**
 * POST /api/client/vehicles/:id/review — el cliente envía su vehículo a revisión: crea una
 * orden de trabajo abierta y sin mecánico. Hasta entonces el taller no ve el vehículo.
 */
clientRouter.post('/vehicles/:id/review', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const vehicle = await findAccessibleVehicle(user, String(req.params.id));
    if (!vehicle) {
      res.status(404).json({ error: 'vehicle_not_found', message: 'Aquest vehicle no existeix o no és teu.' });
      return;
    }
    const open = await pool.query(
      `SELECT id, order_number, status, created_at FROM work_orders
        WHERE vehicle_id = $1 AND status NOT IN ('completed', 'cancelled')
        ORDER BY created_at DESC LIMIT 1`,
      [vehicle.id]
    );
    if (open.rows[0]) {
      res.json({ order: open.rows[0], already: true });
      return;
    }
    // Nova revisió (p. ex. el mes següent): si l'anterior ja està tancada (informe aprovat), el
    // cotxe comença net — una sessió de IA nova en pujar el vídeo o les fotos, i els danys que
    // el client havia afegit es queden a la revisió anterior.
    const closed = await pool.query(
      `SELECT s.session_id FROM vehicle_ai_sessions s JOIN ai_inspection_reports r ON r.session_id = s.session_id
        WHERE s.vehicle_id = $1 AND r.approved_at IS NOT NULL`,
      [vehicle.id]
    );
    if (closed.rows[0]) {
      await pool.query('DELETE FROM vehicle_ai_sessions WHERE vehicle_id = $1', [vehicle.id]);
      await pool.query('UPDATE vehicle_damage_reports SET deleted_at = NOW() WHERE vehicle_id = $1 AND deleted_at IS NULL', [vehicle.id]);
    }
    const { rows } = await pool.query(
      `INSERT INTO work_orders (order_number, workshop_id, vehicle_id, client_id, status, notes)
       SELECT $1, w.id, v.id, v.owner_id, 'scheduled', 'Enviat a revisió pel client'
         FROM vehicles v, (SELECT id FROM workshops ORDER BY created_at, id LIMIT 1) w
        WHERE v.id = $2
       RETURNING id, order_number, status, created_at`,
      [`RV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`, vehicle.id]
    );
    if (!rows[0]) {
      res.status(503).json({ error: 'no_workshop', message: 'No hi ha cap taller donat d’alta.' });
      return;
    }
    res.status(201).json({ order: rows[0] });
  } catch (err) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });
  }
});

/**
 * POST /api/client/orders/:id/accept — un mecánico acepta una revisión sin asignar
 * (o se la reasigna a sí mismo). Pasa a «en inspección».
 */
clientRouter.post('/orders/:id/accept', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
  const user = req.authUser!;
  try {
    const mechanicId = await resolveDbUserId(user);
    const { rows } = await pool.query(
      `UPDATE work_orders
          SET mechanic_id = $1,
              status = CASE WHEN status = 'scheduled' THEN 'in_inspection'::work_order_status ELSE status END,
              updated_at = NOW()
        WHERE id = $2 AND status NOT IN ('completed', 'cancelled')
        RETURNING id, order_number, status`,
      [mechanicId, String(req.params.id)]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'order_not_found' });
      return;
    }
    res.json({ order: rows[0] });
  } catch (err) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });
  }
});

/** POST /api/client/vehicles — registra un vehículo a nombre del usuario. */
clientRouter.post('/vehicles', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const parsed = vehicleSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_vehicle', fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const ownerId = await resolveDbUserId(user);
    const { rows } = await pool.query(
      `INSERT INTO vehicles (owner_id, license_plate, vin, make, model, year, vehicle_type, odometer_km)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id`,
      [ownerId, d.licensePlate, d.vin ?? null, d.make, d.model, d.year ?? null, d.vehicleType, d.odometerKm ?? null]
    );
    const full = await pool.query(`SELECT ${VEHICLE_COLUMNS} FROM vehicles v WHERE v.id = $1`, [rows[0].id]);
    res.status(201).json({ vehicle: full.rows[0] });
  } catch (err) {
    const e = err as { code?: string; constraint?: string; message: string };
    if (e.code === '23505') {
      const field = e.constraint?.includes('vin') ? 'vin' : 'licensePlate';
      res.status(409).json({
        error: 'duplicate_vehicle',
        fields: {
          [field]: [field === 'vin' ? 'Aquest VIN ja està registrat.' : 'Aquesta matrícula ja està registrada.'],
        },
      });
      return;
    }
    res.status(503).json({ error: 'tigerdata_unavailable', message: e.message });
  }
});

interface AiVideo {
  id: string;
  ficha: unknown | null;
  ficha_ia?: unknown | null;
}

/** GET /api/client/vehicles/:id — ficha con ruedas, vídeos 360°, fotos de ruedas y la sesión de la IA (3D). */
clientRouter.get('/vehicles/:id', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const access = await findAccessibleVehicle(user, String(req.params.id));
    if (!access) {
      res.status(404).json({ error: 'vehicle_not_found' });
      return;
    }
    const [vehicle, tires, videos, photos, aiReport] = await Promise.all([
      pool.query(`SELECT ${VEHICLE_COLUMNS} FROM vehicles v WHERE v.id = $1`, [access.id]),
      pool.query(
        `SELECT position, brand, model, size_text, dot_week, dot_year
           FROM tires WHERE vehicle_id = $1 AND is_current ORDER BY position`,
        [access.id]
      ),
      pool.query(
        `SELECT job_id, created_at, status, capture_mode, original_filename, file_size_bytes,
                duration_seconds, ai_ficha, ai_error, completed_at,
                ai_evidences_dir AS ai_ref
           FROM video_360_jobs WHERE vehicle_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [access.id]
      ),
      pool.query(
        `SELECT photo_id, created_at, tire_position, photo_kind, tread_zone, capture_mode,
                status, ai_result, ai_error
           FROM tire_photo_jobs WHERE vehicle_id = $1 ORDER BY created_at DESC LIMIT 60`,
        [access.id]
      ),
      // Sesión de la IA del vehículo (vehicle_ai_sessions) y su informe: vídeo 360°, danys i model 3D
      pool.query(
        `SELECT s.session_id, r.report->'damage_360' AS damage_360, r.approved_at
           FROM vehicle_ai_sessions s
           LEFT JOIN ai_inspection_reports r ON r.session_id = s.session_id
          WHERE s.vehicle_id = $1`,
        [access.id]
      ),
    ]);
    const aiRow = aiReport.rows[0] as { session_id: string; damage_360: AiVideo[] | null; approved_at: string | null } | undefined;
    // el vídeo más reciente con resultado (los ids video360_<epoch> ordenan por fecha)
    const aiVideo = [...(aiRow?.damage_360 ?? [])].reverse().find((v) => v.ficha) ?? null;
    res.json({
      ai: aiRow
        ? {
            session: aiRow.session_id,
            videoId: aiVideo?.id ?? null,
            ficha: aiVideo?.ficha ?? null,
            ficha_ia: aiVideo?.ficha_ia ?? null,
            // informe aprovat: la revisió està tancada i els danys ja no es poden tocar
            approved_at: aiRow.approved_at ?? null,
          }
        : null,
      vehicle: vehicle.rows[0],
      tires: tires.rows,
      videos: videos.rows.map((v) => ({ ...v, streamUrl: `/api/videos-360/${v.job_id}/stream` })),
      photos: photos.rows.map((p) => ({ ...p, imageUrl: `/api/tire-photos/${p.photo_id}/image` })),
    });
  } catch (err) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });
  }
});
