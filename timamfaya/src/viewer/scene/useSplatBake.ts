import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { RealCarProps } from '../contract';
import type { ZoneBoxes } from '../useZoneBoxes';
import { bakeSplatColors, type BakeResult } from './bakeColors';
import { carMaterialData } from './materials';
import type { LoadedCar } from './useCar';

/**
 * One-shot colour bake of the body-paint meshes from the reconstruction, re-run only when
 * the splat, its transform or the body scale change (results cached per car instance, so
 * leaving and re-entering "El teu cotxe" does not bake again).
 */
export function useSplatBake(car: LoadedCar, boxes: ZoneBoxes, realCar: RealCarProps | undefined): BakeResult | null {
  const enabled = !!realCar && realCar.bakeColors !== false;
  const key = enabled ? `${realCar.splatUrl}|${JSON.stringify(realCar.transform)}|${boxes.scale.join(',')}` : null;
  const cache = useRef<{ car: LoadedCar | null; byKey: Map<string, BakeResult> }>({ car: null, byKey: new Map() });
  if (cache.current.car !== car) cache.current = { car, byKey: new Map() };
  const [result, setResult] = useState<{ key: string; bake: BakeResult } | null>(null);
  const statusRef = useRef(realCar?.onStatus);
  statusRef.current = realCar?.onStatus;
  const argsRef = useRef(realCar);
  argsRef.current = realCar;

  useEffect(() => {
    if (!key) return;
    const hit = cache.current.byKey.get(key);
    if (hit) {
      setResult({ key, bake: hit });
      statusRef.current?.('bake', 'ready');
      return;
    }
    const args = argsRef.current;
    if (!args) return;
    const meshes = car.meshes.filter((m) => carMaterialData(m.material as THREE.Material).isPaint);
    const ctl = new AbortController();
    statusRef.current?.('bake', 'loading');
    const t0 = performance.now();
    bakeSplatColors(args.splatUrl, args.transform, meshes, ctl.signal)
      .then((bake) => {
        if (ctl.signal.aborted) return;
        cache.current.byKey.set(key, bake);
        setResult({ key, bake });
        statusRef.current?.('bake', 'ready');
        console.info(
          `[timamfaya] colours baked in ${Math.round(performance.now() - t0)} ms, coverage ${Math.round(bake.coverage * 100)} %, body #${bake.dominant.getHexString()}`,
        );
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        console.warn('[timamfaya] colour bake failed', e);
        statusRef.current?.('bake', 'error', e instanceof Error ? e.message : String(e));
      });
    return () => ctl.abort();
  }, [key, car]);

  return key && result?.key === key ? result.bake : null;
}
