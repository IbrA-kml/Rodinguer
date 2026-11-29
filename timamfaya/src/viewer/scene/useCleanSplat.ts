import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { RealCarProps } from '../contract';
import { cleanSplat } from './cleanSplat';

/** Cleaned splats (Blob URLs) per (video splat, visible car + scale, transform). */
const CACHE = new Map<string, string>();
const CACHE_MAX = 4;

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/**
 * One-shot CLEAN + SNAP of the customer's splat onto the visible car (see cleanSplat.ts).
 * `targetKey` must change whenever the meshes' geometry or world matrices change.
 * Returns the Blob URL of the cleaned .splat (viewer frame, identity transform) or null.
 */
export function useCleanSplat(meshes: THREE.Mesh[] | null, targetKey: string, realCar: RealCarProps | undefined, enabled: boolean): string | null {
  const key = enabled && meshes && realCar ? `${targetKey}|${realCar.splatUrl}|${JSON.stringify(realCar.transform)}` : null;
  const [result, setResult] = useState<{ key: string; url: string } | null>(null);
  const argsRef = useRef(realCar);
  argsRef.current = realCar;
  const meshesRef = useRef(meshes);
  meshesRef.current = meshes;

  useEffect(() => {
    if (!key) return;
    const status = (s: 'loading' | 'ready' | 'error', msg?: string) => argsRef.current?.onStatus?.('clean', s, msg);
    const hit = CACHE.get(key);
    if (hit) {
      setResult({ key, url: hit });
      status('ready');
      return;
    }
    const args = argsRef.current;
    const m = meshesRef.current;
    if (!args || !m) return;
    const ctl = new AbortController();
    status('loading');
    args.onCleanProgress?.(0);
    const t0 = performance.now();
    cleanSplat(args.splatUrl, args.transform, m, ctl.signal, (f) => argsRef.current?.onCleanProgress?.(f))
      .then((res) => {
        if (ctl.signal.aborted) return;
        if (!res.kept) throw new Error('cap gaussiana prop del model');
        const url = URL.createObjectURL(new Blob([res.buffer], { type: 'application/octet-stream' }));
        CACHE.set(key, url);
        if (CACHE.size > CACHE_MAX) {
          const [oldKey, oldUrl] = CACHE.entries().next().value as [string, string];
          CACHE.delete(oldKey);
          URL.revokeObjectURL(oldUrl);
        }
        setResult({ key, url });
        status('ready');
        console.info(`[timamfaya] splat cleaned in ${Math.round(performance.now() - t0)} ms: ${res.kept} / ${res.total} gaussians kept`);
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        console.warn('[timamfaya] splat clean failed', e);
        status('error', e instanceof Error ? e.message : String(e));
      });
    return () => ctl.abort();
  }, [key]);

  return key && result?.key === key ? result.url : null;
}
