import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { zoneCorners } from '@/ficha/placement';
import { ZONAS, type Zona } from '@/ficha/types';
import { ZONE_SPECS } from '@/ficha/zones';
import { noRaycast } from './markers/Marker';
import type { LoadedCar } from './scene/useCar';
import { placeOnCar } from './usePlacements';
import type { ZoneBoxes } from './useZoneBoxes';

/** Dev overlay enabled with `?calib` in the URL. */
export const CALIB = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('calib');

/** Corner colours: (0,0) red, (1,0) green (= +u), (0,1) blue (= +v), (1,1) white. */
const CORNER_COLORS = ['#ef4444', '#22c55e', '#3b82f6', '#ffffff'];

const hue = (s: string) => ([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360) / 360;
const cornerGeom = new THREE.SphereGeometry(0.018, 10, 8);
const centreGeom = new THREE.OctahedronGeometry(0.025);

interface CalibZone {
  zona: Zona;
  outline: THREE.Vector3[];
  corners: THREE.Vector3[];
  label: THREE.Vector3;
  surface: THREE.Vector3 | null;
  color: string;
}

/**
 * Draws, for every one of the 31 zones, the outline + 4 corners of the zone on its host
 * box face (the exact quad `zoneAnchor` interpolates) and the raycast landing point of
 * (u, v) = (0.5, 0.5). Lets a human check left/right and the u/v directions.
 */
export function CalibOverlay({ car, boxes }: { car: LoadedCar; boxes: ZoneBoxes }) {
  const zones = useMemo<CalibZone[]>(() => {
    const out: CalibZone[] = [];
    for (const zona of ZONAS) {
      const box = boxes.zones[zona];
      if (!box) continue;
      const [a, b, c, d] = zoneCorners(ZONE_SPECS[zona], box).map((p) => new THREE.Vector3(...p));
      const label = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
      out.push({
        zona,
        outline: [a, b, d, c, a],
        corners: [a, b, c, d],
        label,
        surface: placeOnCar(car, boxes, zona, 0.5, 0.5)?.point ?? null,
        color: `#${new THREE.Color().setHSL(hue(zona), 0.85, 0.5).getHexString()}`,
      });
    }
    return out;
  }, [car, boxes]);

  return (
    <group>
      {zones.map((z) => (
        <group key={z.zona}>
          <Line points={z.outline} color={z.color} lineWidth={1.5} depthTest={false} transparent opacity={0.9} renderOrder={50} raycast={noRaycast} />
          {z.corners.map((p, i) => (
            <mesh key={i} geometry={cornerGeom} position={p} renderOrder={51} raycast={noRaycast}>
              <meshBasicMaterial color={CORNER_COLORS[i]} depthTest={false} transparent toneMapped={false} />
            </mesh>
          ))}
          {z.surface && (
            <mesh geometry={centreGeom} position={z.surface} renderOrder={51} raycast={noRaycast}>
              <meshBasicMaterial color={z.color} depthTest={false} transparent toneMapped={false} />
            </mesh>
          )}
          <Html position={z.label} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <span className="v3d-calib-label" style={{ borderColor: z.color }}>
              {z.zona}
            </span>
          </Html>
        </group>
      ))}
    </group>
  );
}

/** HTML legend of the calibration colours (rendered outside the canvas). */
export function CalibLegend() {
  return (
    <div className="v3d-calib-legend" aria-hidden>
      <b>?calib</b> <i style={{ background: CORNER_COLORS[0] }} /> u0 v0 <i style={{ background: CORNER_COLORS[1] }} /> u1 v0{' '}
      <i style={{ background: CORNER_COLORS[2] }} /> u0 v1 <i style={{ background: CORNER_COLORS[3] }} /> u1 v1 · ◆ = (0,5 , 0,5) sobre la
      superfície
    </div>
  );
}
