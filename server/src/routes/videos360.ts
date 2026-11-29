import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { pool, withUserContext } from '../db/tigerdata.js';
import { analyzeVideo360, type VideoJob } from '../ai/bridge.js';
import { findAccessibleVehicle } from '../db/ownership.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads/videos-360');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export interface Video360JobRecord {
  job_id: string;
  created_at: string;
  vehicle_id: string | null;
  uploaded_by_sub: string;
  uploader_role: 'cliente' | 'mecanico' | 'admin';
  license_plate: string | null;
  source_platform: 'web' | 'ios' | 'android' | 'api' | 'ai_agent';
  capture_mode: 'record_360' | 'upload_file';
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  duration_seconds: number | null;
  storage_path: string;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'failed';
  ai_ficha: Record<string, unknown> | null;
  ai_error: string | null;
  processing_ms: number | null;
  completed_at: string | null;
}

// In-memory fallback queue if TigerData is temporarily unreachable
const fallbackJobs: Video360JobRecord[] = [];

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/3gpp',
  'video/mpeg',
  'application/octet-stream', // Some mobile clients omit exact video MIME
]);

function inferExtension(originalname: string, mimetype: string): string {
  const fromName = path.extname(originalname).toLowerCase();
  if (['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.3gp'].includes(fromName)) {
    return fromName;
  }
  if (mimetype.includes('webm')) return '.webm';
  if (mimetype.includes('quicktime')) return '.mov';
  return '.mp4';
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const jobId = crypto.randomUUID();
    const ext = inferExtension(file.originalname, file.mimetype);
    cb(null, `${jobId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max 360 walk-around video
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('video/') || ALLOWED_VIDEO_MIMES.has(file.mimetype)) {
      cb(null, true);
      return;
    }
    cb(new Error(`Format no admès (${file.mimetype}). Puja un vídeo MP4, MOV o WebM.`));
  },
});

const aiResultSchema = z.object({
  status: z.enum(['processing', 'completed', 'failed']),
  aiFicha: z.record(z.unknown()).optional(),
  aiEvidencesDir: z.string().optional(),
  aiError: z.string().optional(),
  processingMs: z.number().int().nonnegative().optional(),
});

export const videos360Router = Router();

/**
 * POST /api/videos-360
 * Accepts a recorded or uploaded 360° vehicle walk-around video (Web or React Native),
 * stores it on disk (swappable to S3/GCS), and enqueues a `queued` job in TigerData
 * ready for the future `ia360` (`rodi_damage`) Python AI worker.
 */
videos360Router.post(
  '/',
  requireAuth,
  (req: Request, res: Response, next) => {
    upload.single('video')(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({
          error: 'video_upload_error',
          message: err instanceof Error ? err.message : 'Error en pujar el vídeo 360°',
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
        error: 'missing_video',
        message: 'Has d’adjuntar un fitxer de vídeo al camp multipart "video".',
      });
      return;
    }

    const jobId = path.basename(file.filename, path.extname(file.filename));
    const vehicleIdRaw = typeof req.body?.vehicleId === 'string' && req.body.vehicleId.trim()
      ? req.body.vehicleId.trim()
      : null;
    const isUuid = vehicleIdRaw
      ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vehicleIdRaw)
      : false;
    let vehicleId = isUuid ? vehicleIdRaw : null;

    let licensePlate =
      typeof req.body?.licensePlate === 'string' && req.body.licensePlate.trim()
        ? req.body.licensePlate.trim().toUpperCase()
        : '4821-MTR';

    if (vehicleId) {
      // Un cliente solo puede subir el 360° de sus propios vehículos.
      const vehicle = await findAccessibleVehicle(user, vehicleId).catch(() => null);
      if (!vehicle) {
        fs.rm(file.path, { force: true }, () => {});
        res.status(404).json({ error: 'vehicle_not_found', message: 'Aquest vehicle no existeix o no és teu.' });
        return;
      }
      vehicleId = vehicle.id;
      licensePlate = vehicle.license_plate;
    }

    const captureMode = req.body?.captureMode === 'record_360' ? 'record_360' : 'upload_file';
    const rawPlatform = String(req.body?.platform || 'web').toLowerCase();
    const sourcePlatform = (
      ['web', 'ios', 'android', 'api'].includes(rawPlatform) ? rawPlatform : 'web'
    ) as Video360JobRecord['source_platform'];

    const durationParsed = Number(req.body?.durationSeconds);
    const durationSeconds =
      Number.isFinite(durationParsed) && durationParsed > 0 ? durationParsed : null;

    const storagePath = path.relative(path.resolve(__dirname, '../..'), file.path);

    try {
      const saved = await withUserContext(user.sub, user.role, async (client) => {
        const { rows } = await client.query<Video360JobRecord>(
          `INSERT INTO video_360_jobs (
             job_id, vehicle_id, uploaded_by_sub, uploader_role,
             license_plate, source_platform, capture_mode,
             original_filename, mime_type, file_size_bytes,
             duration_seconds, storage_path, status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'queued')
           RETURNING *`,
          [
            jobId,
            vehicleId,
            user.sub,
            user.role,
            licensePlate,
            sourcePlatform,
            captureMode,
            file.originalname || file.filename,
            file.mimetype || 'video/mp4',
            file.size,
            durationSeconds,
            storagePath,
          ]
        );
        return rows[0];
      });

      // a la IA ara mateix (danys + model 3D), sense esperar: el client va veient l'estat
      if (saved.vehicle_id) void analyzeVideo360(saved as unknown as VideoJob, path.resolve(__dirname, '../..'));
      res.status(201).json({
        uploaded: true,
        persistedIn: 'tigerdata',
        job: {
          ...saved,
          streamUrl: `/api/videos-360/${saved.job_id}/stream`,
        },
        aiPipelineReady: {
          status: 'queued',
          expectedWorker: 'ia360 (python -m rodi_damage)',
          resultCallback: `PATCH /api/videos-360/${saved.job_id}/result`,
          contract: 'ia360/CONTRATO.md',
        },
      });
    } catch {
      const record: Video360JobRecord = {
        job_id: jobId,
        created_at: new Date().toISOString(),
        vehicle_id: vehicleId,
        uploaded_by_sub: user.sub,
        uploader_role: user.role,
        license_plate: licensePlate,
        source_platform: sourcePlatform,
        capture_mode: captureMode,
        original_filename: file.originalname || file.filename,
        mime_type: file.mimetype || 'video/mp4',
        file_size_bytes: file.size,
        duration_seconds: durationSeconds,
        storage_path: storagePath,
        status: 'queued',
        ai_ficha: null,
        ai_error: null,
        processing_ms: null,
        completed_at: null,
      };
      fallbackJobs.unshift(record);

      res.status(201).json({
        uploaded: true,
        persistedIn: 'local_fallback',
        job: {
          ...record,
          streamUrl: `/api/videos-360/${record.job_id}/stream`,
        },
        aiPipelineReady: {
          status: 'queued',
          expectedWorker: 'ia360 (python -m rodi_damage)',
          resultCallback: `PATCH /api/videos-360/${record.job_id}/result`,
          contract: 'ia360/CONTRATO.md',
        },
      });
    }
  }
);

/**
 * GET /api/videos-360
 * Lists uploaded 360° video jobs (RLS-scoped: cliente sees own, mecanico/admin see all).
 */
videos360Router.get('/', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const jobs = await withUserContext(user.sub, user.role, async (client) => {
      const { rows } = await client.query<Video360JobRecord>(
        `SELECT job_id, created_at, vehicle_id, uploaded_by_sub, uploader_role,
                license_plate, source_platform, capture_mode,
                original_filename, mime_type, file_size_bytes, duration_seconds,
                storage_path, status, ai_ficha, ai_error, processing_ms, completed_at
         FROM video_360_jobs
         ${user.role === 'cliente' ? 'WHERE uploaded_by_sub = $1' : ''}
         ORDER BY created_at DESC
         LIMIT 25`,
        user.role === 'cliente' ? [user.sub] : []
      );
      return rows;
    });

    res.json({
      jobs: jobs.map((j) => ({
        ...j,
        streamUrl: `/api/videos-360/${j.job_id}/stream`,
      })),
    });
  } catch {
    const visible =
      user.role === 'cliente'
        ? fallbackJobs.filter((j) => j.uploaded_by_sub === user.sub)
        : fallbackJobs;
    res.json({
      jobs: visible.map((j) => ({
        ...j,
        streamUrl: `/api/videos-360/${j.job_id}/stream`,
      })),
    });
  }
});

/**
 * GET /api/videos-360/queue/next
 * AI Worker Hook (for future `rodi_damage` 360° pipeline):
 * Claims the oldest `queued` video job and returns its local path + metadata.
 */
videos360Router.get(
  '/queue/next',
  requireAuth,
  requireRole('mecanico', 'admin'),
  async (_req, res) => {
    try {
      const { rows } = await pool.query<Video360JobRecord>(
        `SELECT * FROM video_360_jobs
         WHERE status = 'queued'
         ORDER BY created_at ASC
         LIMIT 1`
      );
      if (!rows[0]) {
        res.json({ job: null, message: 'No hi ha cap vídeo 360° pendent a la cua.' });
        return;
      }
      const job = rows[0];
      res.json({
        job: {
          ...job,
          absolutePath: path.resolve(__dirname, '../..', job.storage_path),
          resultCallback: `/api/videos-360/${job.job_id}/result`,
        },
      });
    } catch (err) {
      res.status(503).json({
        error: 'queue_unavailable',
        message: err instanceof Error ? err.message : 'Error consultando cola',
      });
    }
  }
);

/**
 * PATCH /api/videos-360/:jobId/result
 * AI Worker Callback Hook: saves `ficha.json` produced by `rodi_damage` into TigerData.
 */
videos360Router.patch(
  '/:jobId/result',
  requireAuth,
  requireRole('mecanico', 'admin'),
  async (req, res) => {
    const parsed = aiResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_ai_result', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    try {
      const { rows } = await pool.query<Video360JobRecord>(
        `UPDATE video_360_jobs
         SET status = $1,
             ai_ficha = COALESCE($2::jsonb, ai_ficha),
             ai_evidences_dir = COALESCE($3, ai_evidences_dir),
             ai_error = $4,
             processing_ms = COALESCE($5, processing_ms),
             completed_at = CASE WHEN $1 IN ('completed', 'failed') THEN NOW() ELSE completed_at END
         WHERE job_id = $6
         RETURNING *`,
        [
          d.status,
          d.aiFicha ? JSON.stringify(d.aiFicha) : null,
          d.aiEvidencesDir || null,
          d.aiError || null,
          d.processingMs ?? null,
          req.params.jobId,
        ]
      );
      if (!rows[0]) {
        res.status(404).json({ error: 'job_not_found' });
        return;
      }
      res.json({ updated: true, job: rows[0] });
    } catch (err) {
      res.status(503).json({
        error: 'update_failed',
        message: err instanceof Error ? err.message : 'Error guardando ficha.json',
      });
    }
  }
);

/**
 * GET /api/videos-360/:jobId/stream
 * Streams an uploaded 360° video with HTTP Range support for mobile Safari / Chrome playback.
 */
videos360Router.get('/:jobId/stream', (req, res) => {
  const safeId = req.params.jobId.replace(/[^a-zA-Z0-9-]/g, '');
  if (!safeId) {
    res.status(400).json({ error: 'invalid_job_id' });
    return;
  }

  const files = fs.existsSync(UPLOADS_DIR) ? fs.readdirSync(UPLOADS_DIR) : [];
  const match = files.find((f) => f.startsWith(`${safeId}.`));
  if (!match) {
    res.status(404).json({ error: 'video_not_found' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, match);
  const stat = fs.statSync(filePath);
  const ext = path.extname(match).toLowerCase();
  const contentType =
    ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';

  const range = req.headers.range;
  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
  }
});
