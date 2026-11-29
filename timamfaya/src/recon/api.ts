/**
 * "El teu cotxe": 3D reconstruction of the car from its own 360° video
 * (backend/app/api/recon.py → backend/recon/reconstruct.py, Gaussian Splatting).
 */
export type ReconQuality = 'bona' | 'parcial' | 'dubtosa';

export interface ReconStatus {
  status: 'none' | 'queued' | 'running' | 'done' | 'error' | 'unavailable';
  stage?: 'starting' | 'frames' | 'sfm' | 'splat' | 'export' | 'align' | 'done';
  progress?: number;
  elapsed_s?: number;
  queue_position?: number | null;
  error?: string;
  quality?: ReconQuality;
  notes?: string[];
  sfm?: { registered: number; total: number; models: number; pose_flips: number };
  frames?: { width: number | null; height: number | null };
  model?: { gaussians: number; bytes: number; ring_radius: number; ring_radius_p10: number; cam_height: number };
  full?: { gaussians: number; bytes: number };
  source?: 'precalculada';
  /** Template id the precomputed model belongs to (e.g. 'cupra-leon'). */
  car_model?: string;
  reference?: string;
  /** Fit of the clean generic car to the reconstruction (when done and the box could be measured). */
  align?: ReconAlign;
}

/**
 * Alignment of the generic car to the reconstruction (LIVE_CONTRACT.md, `status.align`).
 * Viewer frame: +X driver's left, +Y up, +Z front, metres, ground at y = 0.
 */
export interface ReconAlign {
  /** false → don't overlay; show the raw splat view. */
  ok: boolean;
  /** Which end of the camera loop's long axis is the front. */
  sign: 1 | -1;
  /** 0..1 from the view classifier votes. */
  sign_confidence: number;
  sign_votes?: { used: number; for: number; against: number };
  /** SfM units → metres, assuming the measured car length = 4.5 m. */
  scale: number;
  /** Measured car box (metres). */
  box_m: { length: number; width: number; height: number };
  /** Recon .splat (z-up car frame) → viewer frame. Quaternion is (x, y, z, w). */
  splat_transform: { position: [number, number, number]; quaternion: [number, number, number, number]; scale: number };
  /** Gaussians in `car.splat` (the car box only, no ground/leaves); absent on older results. */
  car_splat?: number | null;
  /** Heading correction measured on the car itself (degrees). */
  yaw_deg?: number | null;
}

const base = (s: string, v: string) => `/demo/recon/${encodeURIComponent(s)}/${encodeURIComponent(v)}`;

export async function fetchRecon(session: string, videoId: string, signal?: AbortSignal): Promise<ReconStatus> {
  const res = await fetch(base(session, videoId), { signal });
  if (res.status === 404) return { status: 'unavailable', error: 'aquest servidor no fa reconstruccions' };
  if (!res.ok) throw new Error(`Error ${res.status} consultant la reconstrucció`);
  return (await res.json()) as ReconStatus;
}

export async function requestRecon(session: string, videoId: string, force = false): Promise<ReconStatus> {
  const res = await fetch(`${base(session, videoId)}${force ? '?force=true' : ''}`, { method: 'POST' });
  if (!res.ok) throw new Error(`Error ${res.status} demanant la reconstrucció`);
  return (await res.json()) as ReconStatus;
}

export const reconFileUrl = (session: string, videoId: string, name: 'model.splat' | 'full.splat' | 'car.splat') =>
  `${base(session, videoId)}/${name}`;

export const STAGE_LABEL: Record<string, string> = {
  starting: 'Preparant…',
  frames: 'Triant els fotogrames més nítids',
  sfm: 'Situant la càmera a cada fotograma',
  splat: 'Construint el cotxe en 3D',
  export: 'Desant el model',
  align: 'Encaixant el model net al teu cotxe',
};
