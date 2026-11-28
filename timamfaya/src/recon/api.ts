/**
 * "El teu cotxe": 3D reconstruction of the car from its own 360° video
 * (backend/app/api/recon.py → backend/recon/reconstruct.py, Gaussian Splatting).
 */
export type ReconQuality = 'bona' | 'parcial' | 'dubtosa';

export interface ReconStatus {
  status: 'none' | 'queued' | 'running' | 'done' | 'error' | 'unavailable';
  stage?: 'starting' | 'frames' | 'sfm' | 'splat' | 'export' | 'done';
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
  reference?: string;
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

export const reconFileUrl = (session: string, videoId: string, name: 'model.splat' | 'full.splat') =>
  `${base(session, videoId)}/${name}`;

export const STAGE_LABEL: Record<string, string> = {
  starting: 'Preparant…',
  frames: 'Triant els fotogrames més nítids',
  sfm: 'Situant la càmera a cada fotograma',
  splat: 'Construint el cotxe en 3D',
  export: 'Desant el model',
};
