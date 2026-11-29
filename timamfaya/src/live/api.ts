/**
 * Upload + live reconstruction API (see src/recon/LIVE_CONTRACT.md).
 * Status polling reuses the shape of src/recon/api.ts, extended with the live preview fields.
 */
import type { ReconQuality, ReconStatus } from '@/recon/api';

export interface LiveCheckpoint { step: number; file: string; gaussians?: number }

export interface LiveStatus extends Omit<ReconStatus, 'frames' | 'sfm'> {
  step?: number;
  iters?: number;
  frames?: { video_frames?: number | null; frames?: number | null; width?: number | null; height?: number | null };
  sfm?: { registered?: number; total?: number; models?: number; points3d?: number; reproj_px?: number; pose_flips?: number };
  preview?: { frames?: string[]; sfm?: string | null; checkpoints?: LiveCheckpoint[] };
  quality?: ReconQuality;
}

/** sfm.json — car frame, z up, origin = loop centre, arbitrary scale. */
export interface SfmPreview {
  ring_radius?: number;
  cameras: { p: [number, number, number]; q: [number, number, number, number]; img?: string }[];
  points: { xyz: number[]; rgb: number[] };
  registered?: number;
  total?: number;
}

const enc = encodeURIComponent;
const reconBase = (s: string, v: string) => `/demo/recon/${enc(s)}/${enc(v)}`;

/** URL of a preview artifact (`frames/f0001.jpg`, `sfm.json`, `splat_00300.splat`). */
export const previewUrl = (s: string, v: string, rel: string) =>
  `${reconBase(s, v)}/preview/${rel.split('/').map(enc).join('/')}`;

export const modelUrl = (s: string, v: string) => `${reconBase(s, v)}/model.splat`;

export async function fetchLive(s: string, v: string, signal?: AbortSignal): Promise<LiveStatus> {
  const res = await fetch(reconBase(s, v), { signal, cache: 'no-store' });
  if (res.status === 404) return { status: 'unavailable', error: 'aquest servidor no fa reconstruccions' };
  if (!res.ok) throw new Error(`Error ${res.status} consultant la reconstrucció`);
  return (await res.json()) as LiveStatus;
}

export async function startRecon(s: string, v: string, force: boolean): Promise<LiveStatus> {
  const res = await fetch(`${reconBase(s, v)}${force ? '?force=true' : ''}`, { method: 'POST' });
  if (!res.ok) throw new Error(`Error ${res.status} demanant la reconstrucció`);
  return (await res.json()) as LiveStatus;
}

export async function fetchSfm(s: string, v: string, rel: string, signal?: AbortSignal): Promise<SfmPreview> {
  const res = await fetch(previewUrl(s, v, rel), { signal });
  if (!res.ok) throw new Error(`Error ${res.status} carregant sfm.json`);
  const j = (await res.json()) as SfmPreview;
  if (!Array.isArray(j.cameras) || !j.points || !Array.isArray(j.points.xyz)) throw new Error('sfm.json mal format');
  return j;
}

export async function createSession(): Promise<string> {
  const res = await fetch('/demo/session', { method: 'POST', body: new FormData() });
  if (!res.ok) throw new Error(`Error ${res.status} creant la sessió`);
  const j = (await res.json()) as { session?: string };
  if (!j.session) throw new Error('el servidor no ha retornat cap sessió');
  return j.session;
}

export interface UploadHandle { promise: Promise<{ id: string }>; abort: () => void }

/** POST /demo/video with XHR so we get upload progress. */
export function uploadVideo(
  session: string,
  file: File,
  recon: 'fresh' | 'auto',
  onProgress: (sent: number, total: number) => void,
  carModel?: string,
): UploadHandle {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<{ id: string }>((resolve, reject) => {
    const fd = new FormData();
    fd.append('session', session);
    fd.append('recon', recon);
    if (carModel) fd.append('car_model', carModel);
    fd.append('video', file, file.name || 'video.mp4');
    xhr.open('POST', '/demo/video');
    xhr.responseType = 'json';
    xhr.upload.onprogress = e => onProgress(e.loaded, e.lengthComputable ? e.total : file.size);
    xhr.onload = () => {
      const body = xhr.response as { id?: string; detail?: unknown } | null;
      if (xhr.status >= 200 && xhr.status < 300 && body?.id) resolve({ id: body.id });
      else reject(new Error(xhr.status ? `el servidor ha respost ${xhr.status}` : 'resposta buida del servidor'));
    };
    xhr.onerror = () => reject(new Error('sense connexió amb el servidor'));
    xhr.onabort = () => reject(new DOMException('Cancel·lat', 'AbortError'));
    xhr.send(fd);
  });
  return { promise, abort: () => xhr.abort() };
}

/** Links between the pages of the app (all relative to /demo/3d/). */
export const links = {
  live: (s: string, v: string) => `?s=${enc(s)}&v=${enc(v)}&live=1`,
  recon: (s: string, v: string) => `?s=${enc(s)}&v=${enc(v)}&mode=recon`,
  damages: (s: string, v: string) => `?s=${enc(s)}&v=${enc(v)}`,
  upload: () => '?nou=1',
};
