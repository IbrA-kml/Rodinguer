import { useEffect, useRef, useState } from 'react';
import type { RealCarProps } from '../contract';
import { bakeSplatColors } from './bakeColors';
import { bakeFrameColors, fetchTexSfm, type BakeTarget, type ColorBake } from './bakeFrames';

/** Finished bakes per (video, car/template, transform, scale): leaving and re-entering is free. */
const CACHE = new Map<string, ColorBake>();
const CACHE_MAX = 6;

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** `tex/f0012.jpg` → `${texBase}/tex/f0012.jpg` with each segment URL-encoded. */
const texUrlOf = (texBase: string) => (rel: string) => `${texBase}/${rel.split('/').map(encodeURIComponent).join('/')}`;

async function runBake(target: BakeTarget, args: RealCarProps, signal: AbortSignal, onProgress: (f: number) => void): Promise<ColorBake> {
  // 1) Colour from the video frames (new runs: sfm.json has intrinsics + tex cameras).
  if (args.sfmUrl && args.texBase) {
    try {
      const sfm = await fetchTexSfm(args.sfmUrl, signal);
      if (sfm) return await bakeFrameColors(sfm, texUrlOf(args.texBase), args.transform, target, signal, onProgress);
    } catch (e) {
      if (isAbort(e)) throw e;
      console.warn('[timamfaya] frame colours failed, falling back to the splat', e);
    }
  }
  // 2) Fallback (older runs): nearest gaussians of the reconstruction.
  const res = await bakeSplatColors(args.splatUrl, args.transform, target.meshes, signal);
  const colors = target.meshes.map((mesh, mi) => {
    const pos = mesh.geometry.getAttribute('position');
    const baked = res.colors.get(mesh) ?? new Float32Array((pos?.count ?? 0) * 3);
    const paint = target.paint[mi];
    const base = target.base[mi];
    // Templates: glass / tyres keep their own look.
    if (paint && base) for (let i = 0; i < paint.length; i++) if (!paint[i]) baked.set(base.subarray(i * 3, i * 3 + 3), i * 3);
    return baked;
  });
  return { colors, dominant: res.dominant, coverage: res.coverage, source: 'splat' };
}

/**
 * One-shot colour bake of the visible car (the sedan's paint meshes or a template) from the
 * customer's video: frames first, splat fallback. `targetKey` must change whenever the
 * target's geometry or world matrices change (template url + scale). Results are cached as
 * arrays aligned with `target.meshes` (deterministic traversal order).
 */
export function useColorBake(target: BakeTarget | null, targetKey: string, realCar: RealCarProps | undefined): ColorBake | null {
  const enabled = !!target && !!realCar && realCar.bakeColors !== false;
  const key = enabled ? `${targetKey}|${realCar.sfmUrl ?? ''}|${realCar.splatUrl}|${JSON.stringify(realCar.transform)}` : null;
  const [result, setResult] = useState<{ key: string; bake: ColorBake } | null>(null);
  const argsRef = useRef(realCar);
  argsRef.current = realCar;
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    if (!key) return;
    const status = (s: 'loading' | 'ready' | 'error', msg?: string) => argsRef.current?.onStatus?.('bake', s, msg);
    const hit = CACHE.get(key);
    if (hit) {
      setResult({ key, bake: hit });
      status('ready');
      return;
    }
    const args = argsRef.current;
    const t = targetRef.current;
    if (!args || !t) return;
    const ctl = new AbortController();
    status('loading');
    args.onProgress?.(0);
    const t0 = performance.now();
    runBake(t, args, ctl.signal, (f) => argsRef.current?.onProgress?.(f))
      .then((bake) => {
        if (ctl.signal.aborted) return;
        CACHE.set(key, bake);
        if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value as string);
        setResult({ key, bake });
        status('ready');
        console.info(
          `[timamfaya] colours (${bake.source}) baked in ${Math.round(performance.now() - t0)} ms, coverage ${Math.round(bake.coverage * 100)} %, body #${bake.dominant.getHexString()}`,
        );
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        console.warn('[timamfaya] colour bake failed', e);
        status('error', e instanceof Error ? e.message : String(e));
      });
    return () => ctl.abort();
  }, [key]);

  return key && result?.key === key ? result.bake : null;
}
