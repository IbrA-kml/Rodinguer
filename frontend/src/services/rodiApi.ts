/**
 * Cliente de la API de IA de Rodi (FastAPI de la rama demo, `backend/app/api/demo.py`).
 * Solo usa endpoints que existen:
 *   POST /demo/session                    -> { session }
 *   POST /demo/video   (session, video)   -> { id, damage: { status } }   IA 360° en segundo plano
 *   GET  /demo/video/{session}/{id}       -> { damage, ficha }             ficha.json cuando termina
 *   GET  /demo/files/{session}/{id}/evidencias/{name}                      imágenes de evidencia
 *   POST /demo/sidewall (session, tire, image)        -> TireAnalysis      OCR del flanco
 *   POST /demo/coin     (session, tire, zone, image)  -> CoinResult        profundidad con moneda de 1 €
 *   GET  /demo/report.pdf?session=                                         informe PDF
 *
 * En desarrollo Vite redirige /rodi-api a http://127.0.0.1:8000 (uvicorn app.main:app).
 */
import type { CoinResult, Ficha, TireAnalysis, TirePosition } from '@/data/types';

export const RODI_API = (import.meta.env.VITE_RODI_API_URL || '/rodi-api').replace(/\/$/, '');

export type DamageStatus = 'queued' | 'running' | 'done' | 'error' | 'unavailable';

export interface VideoUpload {
  id: string;
  duration_s: number | null;
  readable: boolean;
  damage: { status: DamageStatus; error?: string };
}

export interface VideoStatus extends VideoUpload {
  ficha: Ficha | null;
}

export class ApiError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${RODI_API}${path}`, init);
  } catch {
    throw new ApiError('No hay conexión con la API de IA de Rodi.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body && typeof body.detail === 'string' ? body.detail : `HTTP ${res.status}`;
    throw new ApiError(`La API ha respondido con un error: ${detail}`);
  }
  return res.json() as Promise<T>;
}

function form(fields: Record<string, string | Blob>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

export function createSession(vehicle: string): Promise<{ session: string }> {
  return call('/demo/session', { method: 'POST', body: form({ vehicle }) });
}

/** Sube el vídeo 360° con progreso real (XHR, fetch no informa del envío). */
export function uploadVideo(session: string, file: File, onProgress: (ratio: number) => void): Promise<VideoUpload> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${RODI_API}/demo/video`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText) as VideoUpload);
      else reject(new ApiError(`La API ha respondido con un error: HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new ApiError('No hay conexión con la API de IA de Rodi.'));
    xhr.send(form({ session, video: file }));
  });
}

export function videoStatus(session: string, id: string): Promise<VideoStatus> {
  return call(`/demo/video/${encodeURIComponent(session)}/${encodeURIComponent(id)}`);
}

export function readSidewall(session: string, tire: TirePosition, image: File): Promise<TireAnalysis> {
  return call('/demo/sidewall', { method: 'POST', body: form({ session, tire, image }) });
}

export function measureCoin(session: string, tire: TirePosition, zone: CoinResult['zone'], image: File): Promise<CoinResult> {
  return call('/demo/coin', { method: 'POST', body: form({ session, tire, zone, image }) });
}

export const reportUrl = (session: string) => `${RODI_API}/demo/report.pdf?session=${encodeURIComponent(session)}`;

/** Base para resolver `frame`/`recorte` ("evidencias/x.jpg") de una ficha del servidor. */
export const evidenceBaseFor = (session: string, videoId: string) =>
  `${RODI_API}/demo/files/${encodeURIComponent(session)}/${encodeURIComponent(videoId)}/`;
