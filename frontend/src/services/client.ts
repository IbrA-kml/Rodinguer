/**
 * Portal del cliente: API de server/ (Auth0 + Tiger Data).
 *   GET  /api/client/vehicles            -> mis vehículos
 *   POST /api/client/vehicles            -> registrar vehículo
 *   GET  /api/client/vehicles/:id        -> ficha + vídeos 360° + fotos de ruedas
 *   POST /api/videos-360   (multipart: video, vehicleId, captureMode)
 *   POST /api/tire-photos  (multipart: photo, vehicleId, tirePosition, photoKind, captureMode)
 */
import type { Ficha } from '@/data/types';

export type ApiFetch = (path: string, init?: RequestInit) => Promise<Response>;
export type JobStatus = 'uploaded' | 'queued' | 'processing' | 'completed' | 'failed';
export type PhotoPosition = 'front_left' | 'front_right' | 'rear_left' | 'rear_right' | 'spare';
export type PhotoKind = 'sidewall' | 'tread_general';
export type VehicleType = 'turismo' | 'SUV' | 'furgoneta' | 'moto' | 'otro';

export interface ClientVehicle {
  id: string;
  license_plate: string;
  vin: string | null;
  make: string;
  model: string;
  year: number | null;
  vehicle_type: string;
  odometer_km: number | null;
  created_at: string;
  last_video: { job_id: string; status: JobStatus; created_at: string; completed_at: string | null; damage_count: number } | null;
  photo_count: number;
  tires_photographed: number;
  /** Revisión abierta en el taller (orden de trabajo); null = no enviado a revisión. */
  review?: { id: string; order_number: string; status: string; created_at: string; assigned: boolean } | null;
  /** Última revisió acabada (l'informe s'ha enviat al client). */
  last_review?: { order_number: string; completed_at: string | null } | null;
}

export interface VideoJob {
  job_id: string;
  created_at: string;
  status: JobStatus;
  capture_mode: 'record_360' | 'upload_file';
  original_filename: string;
  file_size_bytes: string | number;
  ai_ficha: Ficha | null;
  ai_error: string | null;
  /** «<sessió>/<vídeo>» a la IA en cuanto se le envía (antes de acabar el análisis). */
  ai_ref?: string | null;
  completed_at: string | null;
  streamUrl: string;
}

export interface TirePhoto {
  photo_id: string;
  created_at: string;
  tire_position: PhotoPosition;
  photo_kind: PhotoKind | 'tread_coin';
  capture_mode: 'camera_capture' | 'upload_file';
  status: JobStatus;
  imageUrl: string;
}

export interface VehicleDetail {
  vehicle: ClientVehicle;
  videos: VideoJob[];
  photos: TirePhoto[];
  /** Sesión de la IA del vehículo: vídeo 360° analizado, daños (informe Rodi / IA) y modelo 3D. */
  ai?: { session: string; videoId: string | null; ficha: Ficha | null; ficha_ia: Ficha | null; approved_at?: string | null } | null;
}

export interface NewVehicle {
  licensePlate: string;
  make: string;
  model: string;
  year: number | null;
  odometerKm: number | null;
  vehicleType: VehicleType;
  vin?: string;
}

/** Error de la API con los mensajes por campo del formulario, si los hay. */
export class ClientApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string[]> = {},
  ) {
    super(message);
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
export const apiUrl = (path: string) => `${API_BASE_URL}${path}`;

async function json<T>(res: Promise<Response>): Promise<T> {
  let r: Response;
  try {
    r = await res;
  } catch {
    throw new ClientApiError('No hi ha connexió amb el servidor de Rodi.', 0);
  }
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    const msg =
      r.status === 404
        ? 'No tens accés a aquest vehicle o no existeix.'
        : r.status === 401
          ? 'La sessió ha caducat. Torna a entrar.'
          : (body?.message as string) || 'El servidor no ha pogut completar l’operació.';
    throw new ClientApiError(msg, r.status, body?.fields ?? {});
  }
  return body as T;
}

export const listVehicles = (apiFetch: ApiFetch) =>
  json<{ vehicles: ClientVehicle[] }>(apiFetch('/api/client/vehicles')).then((b) => b.vehicles);

export const getVehicle = (apiFetch: ApiFetch, id: string) =>
  json<VehicleDetail>(apiFetch(`/api/client/vehicles/${encodeURIComponent(id)}`));

/** Borra una foto de rueda (y su lectura en la IA, si era del flanco). */
export const deleteTirePhoto = (apiFetch: ApiFetch, photoId: string) =>
  json<{ deleted: boolean }>(apiFetch(`/api/tire-photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' }));

export const registerVehicle = (apiFetch: ApiFetch, v: NewVehicle) =>
  json<{ vehicle: ClientVehicle }>(apiFetch('/api/client/vehicles', { method: 'POST', body: JSON.stringify(v) })).then(
    (b) => b.vehicle,
  );

/** Subida multipart con progreso real (fetch no informa del envío). */
function uploadWithProgress(
  path: string,
  headers: Record<string, string>,
  fields: Record<string, string | Blob>,
  onProgress: (ratio: number) => void,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl(path));
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: { message?: string } | null = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* respuesta sin JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new ClientApiError(body?.message || `El servidor ha rebutjat el fitxer (HTTP ${xhr.status}).`, xhr.status));
    };
    xhr.onerror = () => reject(new ClientApiError('No hi ha connexió amb el servidor de Rodi.', 0));
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    xhr.send(fd);
  });
}

export function uploadVideo360(
  headers: Record<string, string>,
  vehicleId: string,
  file: File,
  captureMode: 'record_360' | 'upload_file',
  onProgress: (ratio: number) => void,
) {
  return uploadWithProgress('/api/videos-360', headers, { vehicleId, captureMode, platform: 'web', video: file }, onProgress);
}

export function uploadTirePhoto(
  headers: Record<string, string>,
  vehicleId: string,
  position: PhotoPosition,
  kind: PhotoKind,
  file: File,
  captureMode: 'camera_capture' | 'upload_file',
  onProgress: (ratio: number) => void,
) {
  return uploadWithProgress(
    '/api/tire-photos',
    headers,
    { vehicleId, tirePosition: position, photoKind: kind, captureMode, platform: 'web', photo: file },
    onProgress,
  );
}

export const VIDEO_STATUS_LABEL: Record<JobStatus, string> = {
  uploaded: 'Pujat',
  queued: 'En cua per analitzar',
  processing: 'La IA l’està analitzant',
  completed: 'Analitzat',
  failed: 'No s’ha pogut analitzar',
};

export const PHOTO_POSITION_LABEL: Record<PhotoPosition, string> = {
  front_left: 'Davantera esquerra',
  front_right: 'Davantera dreta',
  rear_left: 'Posterior esquerra',
  rear_right: 'Posterior dreta',
  spare: 'Recanvi',
};

export const PHOTO_POSITION_SHORT: Record<PhotoPosition, string> = {
  front_left: 'Dav. esq.',
  front_right: 'Dav. dreta',
  rear_left: 'Post. esq.',
  rear_right: 'Post. dreta',
  spare: 'Recanvi',
};

export const PHOTO_KIND_LABEL: Record<TirePhoto['photo_kind'], string> = {
  sidewall: 'Flanc',
  tread_general: 'Banda de rodament',
  tread_coin: 'Moneda',
};

export const VEHICLE_TYPES: { value: VehicleType; label: string }[] = [
  { value: 'turismo', label: 'Turisme' },
  { value: 'SUV', label: 'SUV' },
  { value: 'furgoneta', label: 'Furgoneta' },
  { value: 'moto', label: 'Moto' },
  { value: 'otro', label: 'Altres' },
];

/** "1234BCD" / "1234 bcd" -> "1234 BCD", la forma en que se ve en la placa. */
export const displayPlate = (plate: string) => plate.replace(/-/g, ' ');

/** El cliente envía el vehículo a revisión: hasta entonces el taller no lo ve. */
export const requestReview = (apiFetch: ApiFetch, vehicleId: string) =>
  json<{ order: { id: string; order_number: string; status: string } }>(
    apiFetch(`/api/client/vehicles/${encodeURIComponent(vehicleId)}/review`, { method: 'POST' }),
  );

/** El mecánico acepta una revisión sin asignar (o se la asigna). */
export const acceptOrder = (apiFetch: ApiFetch, orderId: string) =>
  json<{ order: { id: string; status: string } }>(apiFetch(`/api/client/orders/${encodeURIComponent(orderId)}/accept`, { method: 'POST' }));
