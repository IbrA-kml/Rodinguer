import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { ZoneHost } from '@/ficha/zones';
import type { VehiclePart } from '@/legacy/types';
import { VEHICLE_MODEL } from '../modelConfig';
import { cloneCarMaterial } from './materials';

/** Length the GLB is normalised to (metres). */
export const CAR_LENGTH = 4.5;
/** Node of the shared glass mesh (side + rear windows): zone host `'glass'`. */
const GLASS_NODE = 'sedan_windows__glass';

export interface LoadedCar {
  /** Group owned by the viewer: body-type scale is applied here (wheels included). */
  root: THREE.Group;
  /** Meshes of every zone host (`part__<GlbPart>` nodes, wheels, glass). */
  hosts: Map<ZoneHost, THREE.Mesh[]>;
  meshes: THREE.Mesh[];
  /** Box of the normalised GLB before any body scale (metres, x = width, y = height, z = length). */
  size: { width: number; height: number; length: number };
}

/**
 * Loads the GLB, clones it, normalises it (length ≈ 4.5 m, centred on X/Z, resting on y = 0)
 * and indexes each mesh by its zone host. Each mesh gets its own material clone.
 */
export function useCar(): LoadedCar {
  const gltf = useGLTF(VEHICLE_MODEL.url);
  return useMemo(() => {
    const root = new THREE.Group();
    root.name = 'rodi-car';
    const model = gltf.scene.clone(true);
    root.add(model);

    const raw = new THREE.Box3().setFromObject(model);
    const size = raw.getSize(new THREE.Vector3());
    model.scale.setScalar(CAR_LENGTH / Math.max(size.x, size.z));
    const scaled = new THREE.Box3().setFromObject(model);
    const center = scaled.getCenter(new THREE.Vector3());
    const dims = scaled.getSize(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, scaled.min.y, center.z));
    root.updateMatrixWorld(true);

    const byNode = new Map<string, ZoneHost>();
    for (const [part, names] of Object.entries(VEHICLE_MODEL.partNodes) as Array<[VehiclePart, string[]]>) {
      names.forEach((n) => byNode.set(n, part));
    }
    byNode.set(GLASS_NODE, 'glass');
    const hostOf = (o: THREE.Object3D | null): ZoneHost | undefined => {
      for (; o; o = o.parent) {
        if (o.name.startsWith('part__')) return o.name.slice(6).replace(/_\d+$/, '') as VehiclePart;
        const h = byNode.get(o.name);
        if (h) return h;
      }
      return undefined;
    };

    const hosts = new Map<ZoneHost, THREE.Mesh[]>();
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes.push(mesh);
      const host = hostOf(mesh);
      // Lamps share the body paint material in this GLB but must not be repainted.
      const lamp = typeof host === 'string' && /^(faro|piloto)_/.test(host);
      const src = mesh.material as THREE.Material;
      const isPaint = !lamp && VEHICLE_MODEL.paintMaterials.includes(src.name);
      mesh.material = cloneCarMaterial(src, isPaint);
      if (host) {
        mesh.userData.host = host;
        hosts.set(host, [...(hosts.get(host) ?? []), mesh]);
      }
    });

    return { root, hosts, meshes, size: { width: dims.x, height: dims.y, length: dims.z } };
  }, [gltf]);
}

export const hostOfMesh = (o: THREE.Object3D): ZoneHost | undefined => o.userData.host as ZoneHost | undefined;

useGLTF.preload(VEHICLE_MODEL.url);
