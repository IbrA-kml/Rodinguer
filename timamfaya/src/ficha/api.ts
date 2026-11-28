import type { DemoVideoResponse } from './types';

/** GET /demo/video/{session}/{videoId}: video metadata + damage status + ficha. */
export async function fetchVideo(session: string, videoId: string, signal?: AbortSignal): Promise<DemoVideoResponse> {
  const res = await fetch(`/demo/video/${encodeURIComponent(session)}/${encodeURIComponent(videoId)}`, { signal });
  if (!res.ok) throw new Error(`Error ${res.status}${res.statusText ? ` ${res.statusText}` : ''} consultant el vídeo`);
  return (await res.json()) as DemoVideoResponse;
}

/**
 * Evidence URL for a path relative to ficha.json, same rule as the /demo page and the
 * backend route `/demo/files/{session}/{video_id}/{sub}/{name}`:
 *  - "evidencias/01_x.jpg" (any path with a folder) → .../evidencias/01_x.jpg
 *  - "hoja_contactos.jpg" (bare file next to ficha.json) → .../root/hoja_contactos.jpg
 */
export function evidenceUrl(session: string, videoId: string, relPath: string): string {
  const parts = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
  const name = parts.pop() ?? '';
  const sub = parts.length ? 'evidencias' : 'root';
  return `/demo/files/${session}/${videoId}/${sub}/${encodeURIComponent(name)}`;
}

export interface PollOptions { intervalMs?: number; signal?: AbortSignal }

const PENDING = new Set(['queued', 'running']);

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(signal?.reason ?? new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Polls fetchVideo while `damage.status` is queued/running. Calls `onUpdate` with every
 * response (including the last) and resolves with the final one. Rejects on fetch error or abort.
 */
export async function pollVideo(
  session: string,
  videoId: string,
  onUpdate: (r: DemoVideoResponse) => void,
  { intervalMs = 3000, signal }: PollOptions = {},
): Promise<DemoVideoResponse> {
  for (;;) {
    const r = await fetchVideo(session, videoId, signal);
    onUpdate(r);
    if (!PENDING.has(r.damage?.status ?? '')) return r;
    await wait(intervalMs, signal);
  }
}
