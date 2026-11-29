import { execFile } from 'node:child_process';
import { analyzeTirePhoto, forgetTirePhoto, type PhotoJob } from '../ai/bridge.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { pool, withUserContext } from '../db/tigerdata.js';
import { findAccessibleVehicle } from '../db/ownership.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TIRE_PHOTOS_DIR = path.resolve(__dirname, '../../uploads/tire-photos');

fs.mkdirSync(TIRE_PHOTOS_DIR, { recursive: true });

export interface TirePhotoJobRecord {
  photo_id: string;
  created_at: string;
  vehicle_id: string | null;
  uploaded_by_sub: string;
  uploader_role: 'cliente' | 'mecanico' | 'admin';
  license_plate: string | null;
  tire_position: 'front_left' | 'front_right' | 'rear_left' | 'rear_right' | 'spare';
  photo_kind: 'sidewall' | 'tread_coin' | 'tread_general';
  tread_zone: 'inner' | 'center' | 'outer' | null;
  source_platform: 'web' | 'ios' | 'android' | 'api' | 'ai_agent';
  capture_mode: 'camera_capture' | 'upload_file';
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  storage_path: string;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'failed';
  ai_result: Record<string, unknown> | null;
  ai_error: string | null;
  processing_ms: number | null;
  completed_at: string | null;
}

const fallbackPhotos: TirePhotoJobRecord[] = [];

const VALID_POSITIONS = new Set(['front_left', 'front_right', 'rear_left', 'rear_right', 'spare']);
const VALID_KINDS = new Set(['sidewall', 'tread_coin', 'tread_general']);
const VALID_ZONES = new Set(['inner', 'center', 'outer']);

function inferImageExt(originalname: string, mimetype: string): string {
  const ext = path.extname(originalname).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'].includes(ext)) return ext;
  if (mimetype.includes('png')) return '.png';
  if (mimetype.includes('webp')) return '.webp';
  return '.jpg';
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(TIRE_PHOTOS_DIR, { recursive: true });
    cb(null, TIRE_PHOTOS_DIR);
  },
  filename: (_req, file, cb) => {
    const photoId = crypto.randomUUID();
    const ext = inferImageExt(file.originalname, file.mimetype);
    cb(null, `${photoId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max photo
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/octet-stream') {
      cb(null, true);
      return;
    }
    cb(new Error(`Format no admès (${file.mimetype}). Puja una foto JPG, PNG o WebP.`));
  },
});

const aiPhotoResultSchema = z.object({
  status: z.enum(['processing', 'completed', 'failed']),
  aiResult: z.record(z.unknown()).optional(),
  aiError: z.string().optional(),
  processingMs: z.number().int().nonnegative().optional(),
});

export const tirePhotosRouter = Router();

/**
 * POST /api/tire-photos
 * Available for ALL 3 roles (cliente, mecanico, admin).
 * Captures/uploads a wheel photo (sidewall OCR or 1 EUR coin tread depth) and queues it in TigerData.
 */
tirePhotosRouter.post(
  '/',
  requireAuth,
  (req: Request, res: Response, next) => {
    upload.single('photo')(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({
          error: 'photo_upload_error',
          message: err instanceof Error ? err.message : 'Error en pujar la foto de la roda',
        });
        return;
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    const user = req.authUser!;
    const file = req.file;
    if (!file) {
      res.status(400).json({
        error: 'missing_photo',
        message: 'Has d’adjuntar una imatge al camp multipart "photo".',
      });
      return;
    }

    const photoId = path.basename(file.filename, path.extname(file.filename));
    const vehicleIdRaw = typeof req.body?.vehicleId === 'string' ? req.body.vehicleId.trim() : '';
    let vehicleId: string | null = null;
    let licensePlate =
      typeof req.body?.licensePlate === 'string' && req.body.licensePlate.trim()
        ? req.body.licensePlate.trim().toUpperCase()
        : null;
    if (vehicleIdRaw) {
      // Un cliente solo puede subir fotos de sus propios vehículos.
      const vehicle = await findAccessibleVehicle(user, vehicleIdRaw).catch(() => null);
      if (!vehicle) {
        fs.rm(file.path, { force: true }, () => {});
        res.status(404).json({ error: 'vehicle_not_found', message: 'Aquest vehicle no existeix o no és teu.' });
        return;
      }
      vehicleId = vehicle.id;
      licensePlate = vehicle.license_plate;
    }

    const rawPos = String(req.body?.tirePosition || 'front_left');
    const tirePosition = (VALID_POSITIONS.has(rawPos)
      ? rawPos
      : 'front_left') as TirePhotoJobRecord['tire_position'];

    const rawKind = String(req.body?.photoKind || 'sidewall');
    const photoKind = (VALID_KINDS.has(rawKind)
      ? rawKind
      : 'sidewall') as TirePhotoJobRecord['photo_kind'];

    const rawZone = req.body?.treadZone ? String(req.body.treadZone) : '';
    const treadZone = (VALID_ZONES.has(rawZone) ? rawZone : null) as TirePhotoJobRecord['tread_zone'];

    const captureMode = req.body?.captureMode === 'camera_capture' ? 'camera_capture' : 'upload_file';
    const rawPlatform = String(req.body?.platform || 'web').toLowerCase();
    const sourcePlatform = (
      ['web', 'ios', 'android', 'api'].includes(rawPlatform) ? rawPlatform : 'web'
    ) as TirePhotoJobRecord['source_platform'];

    const storagePath = path.relative(path.resolve(__dirname, '../..'), file.path);

    try {
      const saved = await withUserContext(user.sub, user.role, async (client) => {
        const { rows } = await client.query<TirePhotoJobRecord>(
          `INSERT INTO tire_photo_jobs (
             photo_id, uploaded_by_sub, uploader_role, license_plate,
             tire_position, photo_kind, tread_zone, source_platform, capture_mode,
             original_filename, mime_type, file_size_bytes, storage_path, status, vehicle_id
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'queued',$14)
           RETURNING *`,
          [
            photoId,
            user.sub,
            user.role,
            licensePlate,
            tirePosition,
            photoKind,
            treadZone,
            sourcePlatform,
            captureMode,
            file.originalname || file.filename,
            file.mimetype || 'image/jpeg',
            file.size,
            storagePath,
            vehicleId,
          ]
        );
        return rows[0];
      });

      // a la IA en segundo plano: el cliente no espera; el estado se ve en la foto
      void analyzeTirePhoto(saved as unknown as PhotoJob, path.resolve(__dirname, '../..'));

      res.status(201).json({
        uploaded: true,
        persistedIn: 'tigerdata',
        photo: {
          ...saved,
          imageUrl: `/api/tire-photos/${saved.photo_id}/image`,
        },
        aiPipelineReady: {
          status: 'queued',
          expectedEndpoints: ['/tires/sidewall', '/tires/tread/coin'],
          resultCallback: `PATCH /api/tire-photos/${saved.photo_id}/result`,
        },
      });
    } catch {
      const record: TirePhotoJobRecord = {
        photo_id: photoId,
        created_at: new Date().toISOString(),
        vehicle_id: vehicleId,
        uploaded_by_sub: user.sub,
        uploader_role: user.role,
        license_plate: licensePlate,
        tire_position: tirePosition,
        photo_kind: photoKind,
        tread_zone: treadZone,
        source_platform: sourcePlatform,
        capture_mode: captureMode,
        original_filename: file.originalname || file.filename,
        mime_type: file.mimetype || 'image/jpeg',
        file_size_bytes: file.size,
        storage_path: storagePath,
        status: 'queued',
        ai_result: null,
        ai_error: null,
        processing_ms: null,
        completed_at: null,
      };
      fallbackPhotos.unshift(record);

      res.status(201).json({
        uploaded: true,
        persistedIn: 'local_fallback',
        photo: {
          ...record,
          imageUrl: `/api/tire-photos/${record.photo_id}/image`,
        },
      });
    }
  }
);

/**
 * GET /api/tire-photos
 * Lists uploaded tire photos (RLS-scoped: cliente sees own, mecanico/admin see all).
 */
tirePhotosRouter.get('/', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const photos = await withUserContext(user.sub, user.role, async (client) => {
      // La API es propietaria de la tabla: RLS no filtra, así que se filtra aquí.
      const where: string[] = [];
      const params: unknown[] = [];
      if (user.role === 'cliente') {
        params.push(user.sub);
        where.push(`uploaded_by_sub = $${params.length}`);
      }
      if (typeof req.query.vehicleId === 'string' && req.query.vehicleId) {
        params.push(req.query.vehicleId);
        where.push(`vehicle_id = $${params.length}::uuid`);
      }
      const { rows } = await client.query<TirePhotoJobRecord>(
        `SELECT photo_id, created_at, vehicle_id, uploaded_by_sub, uploader_role, license_plate,
                tire_position, photo_kind, tread_zone, source_platform, capture_mode,
                original_filename, mime_type, file_size_bytes, storage_path, status,
                ai_result, ai_error, processing_ms, completed_at
         FROM tire_photo_jobs
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY created_at DESC
         LIMIT 60`,
        params
      );
      return rows;
    });

    res.json({
      photos: photos.map((p) => ({
        ...p,
        imageUrl: `/api/tire-photos/${p.photo_id}/image`,
      })),
    });
  } catch {
    const visible =
      user.role === 'cliente'
        ? fallbackPhotos.filter((p) => p.uploaded_by_sub === user.sub)
        : fallbackPhotos;
    res.json({
      photos: visible.map((p) => ({
        ...p,
        imageUrl: `/api/tire-photos/${p.photo_id}/image`,
      })),
    });
  }
});

/**
 * GET /api/tire-photos/queue/next & PATCH /api/tire-photos/:photoId/result
 * Hooks ready for the Tire AI backend (sidewall OCR / 1 EUR coin tread depth).
 */
tirePhotosRouter.get(
  '/queue/next',
  requireAuth,
  requireRole('mecanico', 'admin'),
  async (_req, res) => {
    try {
      const { rows } = await pool.query<TirePhotoJobRecord>(
        `SELECT * FROM tire_photo_jobs
         WHERE status = 'queued'
         ORDER BY created_at ASC
         LIMIT 1`
      );
      if (!rows[0]) {
        res.json({ photo: null, message: 'No hi ha cap foto de roda pendent a la cua.' });
        return;
      }
      const p = rows[0];
      res.json({
        photo: {
          ...p,
          absolutePath: path.resolve(__dirname, '../..', p.storage_path),
          resultCallback: `/api/tire-photos/${p.photo_id}/result`,
        },
      });
    } catch (err) {
      res.status(503).json({
        error: 'queue_unavailable',
        message: err instanceof Error ? err.message : 'Error consultando cola de fotos',
      });
    }
  }
);

tirePhotosRouter.patch(
  '/:photoId/result',
  requireAuth,
  requireRole('mecanico', 'admin'),
  async (req, res) => {
    const parsed = aiPhotoResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_ai_result', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    try {
      const { rows } = await pool.query<TirePhotoJobRecord>(
        `UPDATE tire_photo_jobs
         SET status = $1,
             ai_result = COALESCE($2::jsonb, ai_result),
             ai_error = $3,
             processing_ms = COALESCE($4, processing_ms),
             completed_at = CASE WHEN $1 IN ('completed', 'failed') THEN NOW() ELSE completed_at END
         WHERE photo_id = $5
         RETURNING *`,
        [
          d.status,
          d.aiResult ? JSON.stringify(d.aiResult) : null,
          d.aiError || null,
          d.processingMs ?? null,
          req.params.photoId,
        ]
      );
      if (!rows[0]) {
        res.status(404).json({ error: 'photo_not_found' });
        return;
      }
      res.json({ updated: true, photo: rows[0] });
    } catch (err) {
      res.status(503).json({
        error: 'update_failed',
        message: err instanceof Error ? err.message : 'Error en desar el resultat de la IA de la roda',
      });
    }
  }
);

/**
 * DELETE /api/tire-photos/:photoId — borra una foto de rueda: la saca del voto de la IA
 * (si era del flanco), borra la fila y el archivo. El cliente, solo las de sus vehículos;
 * mecánico y admin, cualquiera.
 */
tirePhotosRouter.delete('/:photoId', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const { rows } = await pool.query<TirePhotoJobRecord>('SELECT * FROM tire_photo_jobs WHERE photo_id = $1', [req.params.photoId]);
    const photo = rows[0];
    if (!photo) {
      res.status(404).json({ error: 'photo_not_found' });
      return;
    }
    if (user.role === 'cliente') {
      const mine =
        photo.uploaded_by_sub === user.sub ||
        (photo.vehicle_id ? Boolean(await findAccessibleVehicle(user, photo.vehicle_id).catch(() => null)) : false);
      if (!mine) {
        res.status(404).json({ error: 'photo_not_found' });
        return;
      }
    }
    try {
      await forgetTirePhoto(photo);
    } catch (e) {
      res.status(502).json({ error: 'ai_unavailable', message: `No s’ha pogut treure la foto de la IA: ${(e as Error).message}` });
      return;
    }
    await pool.query('DELETE FROM tire_photo_jobs WHERE photo_id = $1', [photo.photo_id]);
    const file = path.resolve(path.resolve(__dirname, '../..'), photo.storage_path);
    if (file.startsWith(TIRE_PHOTOS_DIR)) fs.rm(file, { force: true }, () => {});
    fs.rm(path.join(TIRE_PHOTOS_DIR, '.previews', `${photo.photo_id}.jpg`), { force: true }, () => {});
    res.json({ deleted: true, photo_id: photo.photo_id });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

/**
 * GET /api/tire-photos/:photoId/image
 * Serves an uploaded tire photo for thumbnails and AI preview.
 */
tirePhotosRouter.get('/:photoId/image', (req, res) => {
  const safeId = req.params.photoId.replace(/[^a-zA-Z0-9-]/g, '');
  if (!safeId) {
    res.status(400).json({ error: 'invalid_photo_id' });
    return;
  }

  const files = fs.existsSync(TIRE_PHOTOS_DIR) ? fs.readdirSync(TIRE_PHOTOS_DIR) : [];
  const match = files.find((f) => f.startsWith(`${safeId}.`));
  if (!match) {
    res.status(404).json({ error: 'photo_not_found' });
    return;
  }

  const filePath = path.join(TIRE_PHOTOS_DIR, match);
  const ext = path.extname(match).toLowerCase();
  // HEIC/HEIF del iPhone: Chrome y Firefox no los pintan. Se sirve una copia JPEG,
  // convertida una vez con `sips` (macOS) y guardada en .previews/.
  if (ext === '.heic' || ext === '.heif') {
    const preview = path.join(TIRE_PHOTOS_DIR, '.previews', `${safeId}.jpg`);
    const send = () => {
      res.setHeader('Content-Type', 'image/jpeg');
      fs.createReadStream(preview).pipe(res);
    };
    if (fs.existsSync(preview)) return send();
    fs.mkdirSync(path.dirname(preview), { recursive: true });
    execFile('sips', ['-s', 'format', 'jpeg', '-Z', '1600', filePath, '--out', preview], { timeout: 30_000 }, (err) => {
      if (err || !fs.existsSync(preview)) {
        res.setHeader('Content-Type', 'image/heic');
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      send();
    });
    return;
  }
  const contentType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(filePath).pipe(res);
});
