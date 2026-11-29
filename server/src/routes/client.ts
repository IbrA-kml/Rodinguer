import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/roles.js';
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
    .min(1, 'Escribe la matrícula')
    .transform(normalizePlate)
    .refine((p) => plateRe.test(p), 'Matrícula no válida. Ejemplo: 1234-BCD'),
  make: z.string().trim().min(1, 'Escribe la marca').max(40),
  model: z.string().trim().min(1, 'Escribe el modelo').max(60),
  year: z
    .number()
    .int()
    .min(1950, 'Año no válido')
    .max(currentYear + 1, 'Año no válido')
    .nullable()
    .optional(),
  odometerKm: z.number().int().min(0, 'Los km no pueden ser negativos').max(2_000_000).nullable().optional(),
  vehicleType: z.enum(['turismo', 'SUV', 'furgoneta', 'moto', 'otro']).default('turismo'),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'El VIN tiene 17 caracteres (sin I, O ni Q)')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

const VEHICLE_COLUMNS = `
  v.id, v.license_plate, v.vin, v.make, v.model, v.year, v.vehicle_type, v.odometer_km, v.created_at,
  (SELECT row_to_json(j) FROM (
     SELECT job_id, status, created_at, completed_at,
            COALESCE(jsonb_array_length(ai_ficha->'danos'), 0) AS damage_count
       FROM video_360_jobs WHERE vehicle_id = v.id ORDER BY created_at DESC LIMIT 1
   ) j) AS last_video,
  (SELECT COUNT(*)::int FROM tire_photo_jobs WHERE vehicle_id = v.id) AS photo_count,
  (SELECT COUNT(DISTINCT tire_position)::int FROM tire_photo_jobs WHERE vehicle_id = v.id) AS tires_photographed`;

/** GET /api/client/vehicles — vehículos del usuario (mecánico/admin: los de todos). */
clientRouter.get('/vehicles', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const ownerId = await resolveDbUserId(user);
    const workshopColumns = user.role === 'cliente' ? '' : `,
        (SELECT row_to_json(active_order) FROM (
           SELECT orders.status, orders.created_at, mechanic.full_name AS mechanic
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
    const { rows } = await pool.query(
      `SELECT ${VEHICLE_COLUMNS}${workshopColumns} FROM vehicles v
        ${user.role === 'cliente' ? 'WHERE v.owner_id = $1' : ''}
        ORDER BY v.created_at DESC`,
      user.role === 'cliente' ? [ownerId] : []
    );
    res.json({ vehicles: rows });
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
          [field]: [field === 'vin' ? 'Ese VIN ya está registrado.' : 'Esa matrícula ya está registrada.'],
        },
      });
      return;
    }
    res.status(503).json({ error: 'tigerdata_unavailable', message: e.message });
  }
});

/** GET /api/client/vehicles/:id — ficha con ruedas, vídeos 360° y fotos de ruedas. */
clientRouter.get('/vehicles/:id', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const access = await findAccessibleVehicle(user, String(req.params.id));
    if (!access) {
      res.status(404).json({ error: 'vehicle_not_found' });
      return;
    }
    const [vehicle, tires, videos, photos] = await Promise.all([
      pool.query(`SELECT ${VEHICLE_COLUMNS} FROM vehicles v WHERE v.id = $1`, [access.id]),
      pool.query(
        `SELECT position, brand, model, size_text, dot_week, dot_year
           FROM tires WHERE vehicle_id = $1 AND is_current ORDER BY position`,
        [access.id]
      ),
      pool.query(
        `SELECT job_id, created_at, status, capture_mode, original_filename, file_size_bytes,
                duration_seconds, ai_ficha, ai_error, completed_at
           FROM video_360_jobs WHERE vehicle_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [access.id]
      ),
      pool.query(
        `SELECT photo_id, created_at, tire_position, photo_kind, tread_zone, capture_mode,
                status, ai_result, ai_error
           FROM tire_photo_jobs WHERE vehicle_id = $1 ORDER BY created_at DESC LIMIT 60`,
        [access.id]
      ),
    ]);
    res.json({
      vehicle: vehicle.rows[0],
      tires: tires.rows,
      videos: videos.rows.map((v) => ({ ...v, streamUrl: `/api/videos-360/${v.job_id}/stream` })),
      photos: photos.rows.map((p) => ({ ...p, imageUrl: `/api/tire-photos/${p.photo_id}/image` })),
    });
  } catch (err) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (err as Error).message });
  }
});
