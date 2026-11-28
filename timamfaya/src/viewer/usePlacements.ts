import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { zoneAnchor, type Vec3 } from '@/ficha/placement';
import type { Zona } from '@/ficha/types';
import { ZONE_SPECS } from '@/ficha/zones';
import type { DamageMarker } from './contract';
import type { LoadedCar } from './scene/useCar';
import type { ZoneBoxes } from './useZoneBoxes';

/** Where a marker sits on the bodywork (vehicle frame). */
export interface Placement {
  /** Surface point, already lifted SURFACE_OFFSET along `normal`. */
  point: THREE.Vector3;
  /** Unit normal of the hit face, pointing out of the car (towards the ray origin). */
  normal: THREE.Vector3;
  /** Unit outward direction of the zone face (opposite of the ray). */
  outward: THREE.Vector3;
  /** How the point was found: on the host, on another car mesh, or the raw box face. */
  via: 'host' | 'car' | 'face';
}

const SURFACE_OFFSET = 0.015;
/** Rays start 5 cm outside the zone box; anything beyond this is not "the zone" any more. */
const RAY_FAR = 4;

// three-mesh-bvh (patched in by <Bvh>) stops at the first triangle per mesh.
const caster = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });
const normalMatrix = new THREE.Matrix3();

function hitAlong(origin: THREE.Vector3, dir: THREE.Vector3, targets: THREE.Object3D[]): THREE.Intersection | undefined {
  if (!targets.length) return undefined;
  caster.set(origin, dir);
  caster.far = RAY_FAR;
  return caster.intersectObjects(targets, false)[0];
}

/** Places one (zona, u, v) on the car. Exported for the calibration overlay. */
export function placeOnCar(car: LoadedCar, boxes: ZoneBoxes, zona: Zona, u: number, v: number): Placement | null {
  const spec = ZONE_SPECS[zona];
  const box = spec && boxes.zones[zona];
  if (!spec || !box) return null;
  const anchor = zoneAnchor(spec, box, u, v);
  const origin = new THREE.Vector3(...(anchor.point as Vec3));
  const dir = new THREE.Vector3(...(anchor.dir as Vec3)).normalize();
  const outward = dir.clone().negate();

  const hostMeshes = spec.hosts.flatMap((h) => car.hosts.get(h) ?? []);
  let via: Placement['via'] = 'host';
  let hit = hitAlong(origin, dir, hostMeshes);
  if (!hit) {
    via = 'car';
    hit = hitAlong(origin, dir, car.meshes);
  }
  if (!hit) {
    // No geometry along the ray: keep the box-face point (honest, visibly floating).
    return { point: origin.addScaledVector(dir, 0.05), normal: outward.clone(), outward, via: 'face' };
  }

  const normal = outward.clone();
  if (hit.face) {
    normalMatrix.getNormalMatrix(hit.object.matrixWorld);
    normal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
    // Double-sided GLB: make the normal face the ray origin.
    if (normal.dot(dir) > 0) normal.negate();
  }
  const point = hit.point.clone().addScaledVector(normal, SURFACE_OFFSET);
  return { point, normal, outward, via };
}

/**
 * Placement of every marker, memoised per (zona, u, v) for the current car + body type
 * (the cache is dropped whenever `boxes` changes, i.e. on a body-type change).
 */
export function usePlacements(car: LoadedCar, boxes: ZoneBoxes, markers: DamageMarker[]): Map<string, Placement> {
  const cache = useRef<{ boxes: ZoneBoxes | null; byKey: Map<string, Placement | null> }>({ boxes: null, byKey: new Map() });
  return useMemo(() => {
    if (cache.current.boxes !== boxes) cache.current = { boxes, byKey: new Map() };
    const byKey = cache.current.byKey;
    const result = new Map<string, Placement>();
    for (const m of markers) {
      const key = `${m.zona}|${m.u}|${m.v}`;
      if (!byKey.has(key)) byKey.set(key, placeOnCar(car, boxes, m.zona, m.u, m.v));
      const p = byKey.get(key);
      if (p) result.set(m.id, p);
    }
    return result;
  }, [car, boxes, markers]);
}
