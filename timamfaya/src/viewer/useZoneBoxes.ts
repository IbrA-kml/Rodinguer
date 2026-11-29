import { useMemo } from 'react';
import * as THREE from 'three';
import { zCropSlice, type BoxLike } from '@/ficha/placement';
import { ZONAS, type Zona } from '@/ficha/types';
import { ZONE_SPECS, type ZoneHost } from '@/ficha/zones';
import { BODY_PRESETS } from '@/personalize/body';
import type { BodyType } from './contract';
import type { LoadedCar } from './scene/useCar';

export interface ZoneBoxes {
  bodyType: BodyType;
  /** Per-axis scale applied to the car root (preset or custom fit). */
  scale: [number, number, number];
  /** World-space (= vehicle frame) box of each host, after normalisation and body scaling. */
  hosts: Map<ZoneHost, THREE.Box3>;
  /** Union of the zone's host boxes, or null if none of its hosts exists in the GLB. */
  zones: Record<Zona, BoxLike | null>;
}

export const toBoxLike = (b: THREE.Box3): BoxLike => ({ min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] });

/** Scale of the car root: custom fit when given, else the body-type preset. */
export function resolveBodyScale(bodyType: BodyType, custom?: [number, number, number] | null): [number, number, number] {
  if (custom && custom.length === 3 && custom.every((v) => Number.isFinite(v) && v > 0)) return custom;
  return (BODY_PRESETS[bodyType] ?? BODY_PRESETS.sedan).scale;
}

/**
 * Applies the body scale (preset or custom) to the car root and measures every host / zone box.
 *
 * The car root sits at the scene origin under identity parents, so world space IS the
 * vehicle frame (+X driver's left, +Y up, +Z front). The scale is a (deterministic,
 * idempotent) mutation of the viewer-owned root, done here so boxes and raycasts below
 * always see the same transform.
 */
export function useZoneBoxes(car: LoadedCar, bodyType: BodyType, customScale?: [number, number, number] | null): ZoneBoxes {
  const [sx, sy, sz] = resolveBodyScale(bodyType, customScale);
  return useMemo(() => {
    car.root.scale.set(sx, sy, sz);
    car.root.updateMatrixWorld(true);

    const hosts = new Map<ZoneHost, THREE.Box3>();
    for (const [host, meshes] of car.hosts) {
      const box = new THREE.Box3();
      meshes.forEach((m) => box.expandByObject(m));
      if (!box.isEmpty()) hosts.set(host, box);
    }

    const zones = {} as Record<Zona, BoxLike | null>;
    for (const zona of ZONAS) {
      const spec = ZONE_SPECS[zona];
      const union = new THREE.Box3();
      for (const h of spec.hosts) {
        const b = hosts.get(h);
        if (b) union.union(b);
      }
      if (union.isEmpty()) {
        zones[zona] = null;
        continue;
      }
      const slice = zCropSlice(spec, toBoxLike(union));
      if (slice) {
        // An AABB crop cannot isolate e.g. the rear window from the shared glass mesh:
        // rebuild the box from the host VERTICES whose z lies inside the slice.
        const meshes = spec.hosts.flatMap((h) => car.hosts.get(h) ?? []);
        const cropped = vertexBoxInZ(meshes, slice[0], slice[1]);
        zones[zona] = cropped ? toBoxLike(cropped) : null;
      } else {
        zones[zona] = toBoxLike(union);
      }
    }
    return { bodyType, scale: [sx, sy, sz], hosts, zones };
  }, [car, bodyType, sx, sy, sz]);
}

const tmpV = new THREE.Vector3();

/** World box of the vertices of `meshes` with z ∈ [z0, z1], or null if none. */
function vertexBoxInZ(meshes: THREE.Mesh[], z0: number, z1: number): THREE.Box3 | null {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      // getX/Y/Z de-normalise quantized (KHR_mesh_quantization) attributes.
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
      if (tmpV.z >= z0 && tmpV.z <= z1) box.expandByPoint(tmpV);
    }
  }
  return box.isEmpty() ? null : box;
}
