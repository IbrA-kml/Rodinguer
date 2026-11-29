/**
 * Puente con la IA de Rodi (FastAPI, backend/, /demo/*) para lo que sube el cliente.
 *
 * Antes las fotos de ruedas del portal se guardaban en `tire_photo_jobs` como «queued» y
 * nadie las procesaba. Ahora, al subirlas (y al arrancar la API, las que quedaron en cola):
 *   - el vehículo tiene UNA sesión de IA (`vehicle_ai_sessions`), la misma que usa el
 *     panel del mecánico, así que los dos ven una sola inspección;
 *   - flanco → POST /demo/burst/photo (cada foto suma votos en su rueda: medida, carga,
 *     marca, DOT); banda → POST /demo/grooves (estimación experimental de los tres surcos);
 *     moneda → POST /demo/coin;
 *   - el resultado vuelve a `tire_photo_jobs` (completed / failed con el motivo).
 * La IA escribe la inspección entera en Tiger Data (ai_inspection_reports) por su cuenta.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { pool } from '../db/tigerdata.js';

export const AI_URL = (process.env.RODI_AI_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const AI_TIRES = new Set(['front_left', 'front_right', 'rear_left', 'rear_right']);

export interface PhotoJob {
  photo_id: string;
  vehicle_id: string | null;
  license_plate: string | null;
  tire_position: string;
  photo_kind: string;
  tread_zone?: string | null;
  storage_path: string;
  mime_type: string;
}

async function ai(pathname: string, body: FormData): Promise<Record<string, unknown>> {
  const r = await fetch(`${AI_URL}${pathname}`, { method: 'POST', body });
  const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(typeof json.detail === 'string' ? json.detail : `La IA ha respondido ${r.status}`);
  return json;
}

/**
 * Bytes que la IA (OpenCV) puede leer. Las fotos del iPhone llegan en HEIC/HEIF, que OpenCV
 * no decodifica: se pasan a JPEG con `sips` (macOS, también en el Mac Mini de la demo).
 */
async function readableImage(file: string, mime: string): Promise<{ bytes: Buffer; type: string }> {
  const heic = /heic|heif/i.test(mime) || /\.(heic|heif)$/i.test(file);
  if (!heic) return { bytes: await fs.readFile(file), type: mime || 'image/jpeg' };
  const out = path.join(os.tmpdir(), `rodi-${path.basename(file)}.jpg`);
  try {
    await promisify(execFile)('sips', ['-s', 'format', 'jpeg', file, '--out', out], { timeout: 30_000 });
  } catch {
    throw new Error('La foto és en HEIC (iPhone) i aquest servidor no la pot convertir. Puja-la en JPG.');
  }
  try {
    return { bytes: await fs.readFile(out), type: 'image/jpeg' };
  } finally {
    await fs.rm(out, { force: true });
  }
}

/** Ancho/alto de un JPEG (marcador SOF), para saber si la foto de la banda es la guiada 3:4. */
function jpegSize(b: Buffer): { w: number; h: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

/** La sesión de IA del vehículo; la crea (con la matrícula como nombre) la primera vez. */
export async function sessionForVehicle(vehicleId: string, plate: string): Promise<string> {
  const found = await pool.query<{ session_id: string }>('SELECT session_id FROM vehicle_ai_sessions WHERE vehicle_id = $1', [vehicleId]);
  if (found.rows[0]) return found.rows[0].session_id;
  const fd = new FormData();
  fd.append('vehicle', plate);
  const { session } = (await ai('/demo/session', fd)) as { session: string };
  await pool.query('INSERT INTO vehicle_ai_sessions (vehicle_id, session_id) VALUES ($1, $2) ON CONFLICT (vehicle_id) DO NOTHING', [
    vehicleId,
    session,
  ]);
  // si otra petición la creó a la vez, gana la que quedó guardada
  const again = await pool.query<{ session_id: string }>('SELECT session_id FROM vehicle_ai_sessions WHERE vehicle_id = $1', [vehicleId]);
  return again.rows[0]?.session_id ?? session;
}

async function setStatus(photoId: string, status: 'processing' | 'completed' | 'failed', result: unknown, error: string | null, ms: number | null) {
  await pool.query(
    `UPDATE tire_photo_jobs
        SET status = $1::video_job_status, ai_result = COALESCE($2::jsonb, ai_result), ai_error = $3,
            processing_ms = COALESCE($4, processing_ms),
            completed_at = CASE WHEN $1 IN ('completed', 'failed') THEN NOW() ELSE completed_at END
      WHERE photo_id = $5`,
    [status, result == null ? null : JSON.stringify(result), error, ms, photoId],
  );
}

/** Manda una foto del cliente a la IA y deja el resultado en tire_photo_jobs. Nunca lanza. */
export async function analyzeTirePhoto(job: PhotoJob, serverRoot: string): Promise<void> {
  const t0 = Date.now();
  try {
    if (!job.vehicle_id || !job.license_plate) throw new Error('La foto no està associada a cap vehicle.');
    if (!AI_TIRES.has(job.tire_position)) throw new Error('La IA només analitza les quatre rodes muntades (no la de recanvi).');
    await setStatus(job.photo_id, 'processing', null, null, null);
    const session = await sessionForVehicle(job.vehicle_id, job.license_plate);
    const { bytes, type } = await readableImage(path.resolve(serverRoot, job.storage_path), job.mime_type);
    const fd = new FormData();
    fd.append('session', session);
    fd.append('tire', job.tire_position);
    let result: Record<string, unknown>;
    if (job.photo_kind === 'sidewall') {
      fd.append('image', new Blob([new Uint8Array(bytes)], { type }), 'flanco.jpg');
      const r = (await ai('/demo/burst/photo', fd)) as {
        photo?: string;
        sidewall?: { size_text?: string | null; brand?: string | null; dot?: { date_code?: string } | null };
        burst?: { photos: number; fields: Record<string, { value: string | null; done: boolean }> };
      };
      result = {
        session,
        kind: 'sidewall',
        // nombre de la foto en la ráfaga de la IA: para sacarla del voto si se borra
        ai_photo: r.photo ?? null,
        size_text: r.sidewall?.size_text ?? null,
        brand: r.sidewall?.brand ?? null,
        dot: r.sidewall?.dot?.date_code ?? null,
        photos_voted: r.burst?.photos ?? null,
        fields: r.burst?.fields ?? null,
      };
    } else if (job.photo_kind === 'tread_coin') {
      fd.append('zone', job.tread_zone || 'center');
      fd.append('image', new Blob([new Uint8Array(bytes)], { type }), 'moneda.jpg');
      const r = await ai('/demo/coin', fd);
      result = { session, kind: 'tread_coin', depth_mm: r.depth_mm ?? null, zone: r.zone ?? null, warnings: r.warnings ?? [] };
    } else {
      // Foto guiada por el arco (vertical 3:4): comparador de los tres surcos (mm, experimental).
      // Foto libre, o el comparador sin referencias: intervalo de profundidad con los modelos
      // C + D (segmenta la banda y la clasifica: «3-4 mm»; nunca un valor en mm).
      const size = jpegSize(bytes);
      const guided = size != null && Math.abs(size.w / size.h - 0.75) <= 0.015;
      let grooves: Record<string, number | null> | null = null;
      let grooveCapture: string | null = null;
      if (guided) {
        const g = new FormData();
        g.append('session', session);
        g.append('tire', job.tire_position);
        g.append('image', new Blob([new Uint8Array(bytes)], { type }), 'banda.jpg');
        const gr = (await ai('/demo/grooves', g)) as { experimental_mm?: Record<string, number | null>; capture?: string };
        grooves = gr.experimental_mm ?? null;
        grooveCapture = gr.capture ?? null;
      }
      if (grooves && Object.values(grooves).some((v) => v != null)) {
        result = { session, kind: 'tread_general', method: 'groove_reference', ai_photo: grooveCapture, experimental_mm: grooves, requires_review: true };
      } else {
        fd.append('image', new Blob([new Uint8Array(bytes)], { type }), 'banda.jpg');
        const r = (await ai('/demo/tread-interval', fd)) as {
          interval?: { label: string; low_mm: number; high_mm: number; confidence: number } | null;
          reason?: string | null;
          capture?: string;
        };
        result = {
          session,
          kind: 'tread_general',
          method: 'interval_classifier',
          ai_photo: r.interval ? r.capture ?? null : null,
          interval: r.interval ?? null,
          note: r.interval ? 'Estimació experimental per interval: cal revisar-la amb el profundímetre.' : r.reason ?? 'Sense estimació.',
          requires_review: true,
        };
      }
    }
    await setStatus(job.photo_id, 'completed', result, null, Date.now() - t0);
  } catch (e) {
    await setStatus(job.photo_id, 'failed', null, e instanceof Error ? e.message : String(e), Date.now() - t0).catch(() => {});
  }
}

/** Al arrancar: las fotos que quedaron en cola (p. ej. subidas cuando la IA no estaba). */
export async function drainQueuedPhotos(serverRoot: string): Promise<number> {
  const { rows } = await pool.query<PhotoJob>(
    `SELECT photo_id, vehicle_id, license_plate, tire_position::text AS tire_position, photo_kind::text AS photo_kind,
            tread_zone::text AS tread_zone, storage_path, mime_type
       FROM tire_photo_jobs WHERE status = 'queued' AND vehicle_id IS NOT NULL
      ORDER BY created_at LIMIT 100`,
  );
  for (const job of rows) await analyzeTirePhoto(job, serverRoot);
  return rows.length;
}

/** Saca de la IA lo que aportó una foto que se borra: su lectura del flanco o su estimación de la banda. */
export async function forgetTirePhoto(job: { tire_position: string; ai_result: Record<string, unknown> | null }): Promise<void> {
  const r = job.ai_result;
  if (!r || typeof r.session !== 'string' || typeof r.ai_photo !== 'string') return;
  const route = r.kind === 'sidewall' ? 'burst/photo' : r.kind === 'tread_general' ? 'tread-photo' : null;
  if (!route) return;
  const url = `${AI_URL}/demo/${route}/${encodeURIComponent(r.session)}/${encodeURIComponent(job.tire_position)}/${encodeURIComponent(r.ai_photo)}`;
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`La IA ha respondido ${res.status}`);
}

/* ---------- Vídeo 360° del client → IA de danys + reconstrucció 3D ---------- */

export interface VideoJob {
  job_id: string;
  vehicle_id: string | null;
  license_plate: string | null;
  storage_path: string;
  original_filename: string;
  mime_type: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function setVideoStatus(
  jobId: string,
  status: 'processing' | 'completed' | 'failed',
  fields: { ficha?: unknown; error?: string | null; ms?: number | null; aiRef?: string | null } = {},
) {
  await pool.query(
    `UPDATE video_360_jobs
        SET status = $1::video_job_status,
            ai_ficha = COALESCE($2::jsonb, ai_ficha),
            ai_error = $3,
            processing_ms = COALESCE($4, processing_ms),
            ai_evidences_dir = COALESCE($5, ai_evidences_dir),
            completed_at = CASE WHEN $1 IN ('completed', 'failed') THEN NOW() ELSE completed_at END
      WHERE job_id = $6`,
    [status, fields.ficha == null ? null : JSON.stringify(fields.ficha), fields.error ?? null, fields.ms ?? null, fields.aiRef ?? null, jobId],
  );
}

/**
 * El vídeo que puja el client va a la mateixa sessió de IA del vehicle que fa servir el taller
 * (POST /demo/video, recon=auto): la IA de danys l'analitza i en fa el model 3D (precalculat si
 * és un vídeo conegut, o el reconstrueix). El resultat torna a video_360_jobs i la IA escriu
 * l'informe a Tiger Data, així el client i el taller veuen els danys i «El teu cotxe». Nunca lanza.
 */
export async function analyzeVideo360(job: VideoJob, serverRoot: string): Promise<void> {
  const t0 = Date.now();
  try {
    if (!job.vehicle_id || !job.license_plate) throw new Error('El vídeo no està associat a cap vehicle.');
    const session = await sessionForVehicle(job.vehicle_id, job.license_plate);
    const file = path.resolve(serverRoot, job.storage_path);
    const blob = await (await import('node:fs')).openAsBlob(file, { type: job.mime_type || 'video/mp4' });
    const fd = new FormData();
    fd.append('session', session);
    fd.append('recon', 'auto');
    fd.append('video', blob, job.original_filename || path.basename(file));
    const up = (await ai('/demo/video', fd)) as { id: string; readable?: boolean; damage?: { status?: string; error?: string } };
    const aiRef = `${session}/${up.id}`;
    if (up.readable === false) throw new Error('La IA no ha pogut llegir el vídeo.');
    if (up.damage?.status === 'unavailable' || up.damage?.status === 'error') throw new Error(up.damage.error || 'La IA de danys no està disponible.');
    await setVideoStatus(job.job_id, 'processing', { aiRef });
    // l'anàlisi de danys triga un o dos minuts; la reconstrucció continua sola a la IA
    for (let i = 0; i < 180; i++) {
      await sleep(5000);
      const r = await fetch(`${AI_URL}/demo/video/${encodeURIComponent(session)}/${encodeURIComponent(up.id)}`);
      if (!r.ok) continue;
      const st = (await r.json()) as { damage?: { status?: string; error?: string }; ficha?: unknown };
      if (st.damage?.status === 'done' && st.ficha) {
        await setVideoStatus(job.job_id, 'completed', { ficha: st.ficha, ms: Date.now() - t0, aiRef });
        return;
      }
      if (st.damage?.status === 'error') throw new Error(st.damage.error || 'La IA de danys ha fallat amb aquest vídeo.');
    }
    throw new Error('La IA ha trigat massa a analitzar el vídeo.');
  } catch (e) {
    await setVideoStatus(job.job_id, 'failed', { error: (e as Error).message, ms: Date.now() - t0 }).catch(() => {});
  }
}

/** Vídeos que van quedar en cua o a mitges (pujats sense IA o amb l'API aturada): a la IA ara. */
export async function drainQueuedVideos(serverRoot: string): Promise<number> {
  const { rows } = await pool.query<VideoJob>(
    `SELECT job_id, vehicle_id, license_plate, storage_path, original_filename, mime_type
       FROM video_360_jobs
      WHERE status IN ('queued', 'processing') AND vehicle_id IS NOT NULL AND created_at > NOW() - INTERVAL '2 days'
      ORDER BY created_at`,
  );
  for (const j of rows) void analyzeVideo360(j, serverRoot);
  return rows.length;
}
