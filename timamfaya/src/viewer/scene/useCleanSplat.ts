import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { RealCarProps } from '../contract';
import { cleanSplat } from './cleanSplat';

export interface CleanedSplat {
  url: string;
  /** Where the real skin exists (viewer frame) — drives the object's hole mask. */
  centers: Float32Array;
  alphas: Float32Array;
  colors: Uint8Array;
}

/** Cleaned splats per (video splat, visible car + scale, transform). */
const CACHE = new Map<string, CleanedSplat>();
const CACHE_MAX = 4;

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/**
 * One-shot CLEAN + SNAP of the customer's splat onto the visible car (see cleanSplat.ts).
 * `targetKey` must change whenever the meshes' geometry or world matrices change.
 * Returns the Blob URL of the cleaned .splat (viewer frame, identity transform) or null.
 */
export function useCleanSplat(meshes: THREE.Mesh[] | null, targetKey: string, realCar: RealCarProps | undefined, enabled: boolean): CleanedSplat | null {
  const key = enabled && meshes && realCar ? `${targetKey}|${realCar.splatUrl}|${JSON.stringify(realCar.transform)}` : null;
  const [result, setResult] = useState<{ key: string; value: CleanedSplat } | null>(null);
  const argsRef = useRef(realCar);
  argsRef.current = realCar;
  const meshesRef = useRef(meshes);
  meshesRef.current = meshes;

  useEffect(() => {
    if (!key) return;
    const status = (s: 'loading' | 'ready' | 'error', msg?: string) => argsRef.current?.onStatus?.('clean', s, msg);
    const hit = CACHE.get(key);
    if (hit) {
      setResult({ key, value: hit });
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
        const value: CleanedSplat = { url, centers: res.centers, alphas: res.alphas, colors: res.colors };
        CACHE.set(key, value);
        if (CACHE.size > CACHE_MAX) {
          const [oldKey, old] = CACHE.entries().next().value as [string, CleanedSplat];
          CACHE.delete(oldKey);
          URL.revokeObjectURL(old.url);
        }
        setResult({ key, value });
        status('ready');
        console.info(`[timamfaya] splat cleaned in ${Math.round(performance.now() - t0)} ms: ${res.kept} / ${res.total} kept, ICP offset ${res.offset.map((v) => v.toFixed(3)).join(', ')} m`);
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        console.warn('[timamfaya] splat clean failed', e);
        status('error', e instanceof Error ? e.message : String(e));
      });
    return () => ctl.abort();
  }, [key]);

  return key && result?.key === key ? result.value : null;
}
