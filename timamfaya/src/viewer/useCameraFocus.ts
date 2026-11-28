import { useThree } from '@react-three/fiber';
import type CameraControlsImpl from 'camera-controls';
import { useEffect, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { zoneAnchor, zoneCorners } from '@/ficha/placement';
import type { Zona } from '@/ficha/types';
import { ZONE_SPECS } from '@/ficha/zones';
import { fitDistance, poseFromOutside, type CameraPose } from './camera';
import type { LoadedCar } from './scene/useCar';
import { placeOnCar, type Placement } from './usePlacements';
import type { ZoneBoxes } from './useZoneBoxes';

/** Radius kept in frame around a selected damage (metres): the dot plus its surroundings. */
const MARKER_FRAME_RADIUS = 0.75;

function flyTo(c: CameraControlsImpl | null, pose: CameraPose) {
  if (!c) return;
  const { position: p, target: t } = pose;
  void c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true);
}

interface FocusArgs {
  controlsRef: MutableRefObject<CameraControlsImpl | null>;
  fitRef: MutableRefObject<number>;
  car: LoadedCar;
  boxes: ZoneBoxes;
  selected: Placement | null;
  focusZone: Zona | null;
  onFocus: () => void;
}

/**
 * Smoothly flies the camera to the selected marker / focused zone, looking at it from
 * outside along its outward direction, at a distance that frames it on the current
 * viewport (portrait phones: limited by the horizontal FOV).
 */
export function useCameraFocus({ controlsRef, fitRef, car, boxes, selected, focusZone, onFocus }: FocusArgs) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    if (!selected) return;
    const outward = selected.normal.clone().multiplyScalar(0.6).addScaledVector(selected.outward, 0.4).normalize();
    const d = THREE.MathUtils.clamp(fitDistance(MARKER_FRAME_RADIUS, camera, size.width, size.height), 1.6, fitRef.current);
    onFocus();
    flyTo(controlsRef.current, poseFromOutside(selected.point, outward, d));
    // Only re-fly when the selection (or its placement) changes, not on resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  useEffect(() => {
    if (!focusZone) return;
    const spec = ZONE_SPECS[focusZone];
    const box = spec && boxes.zones[focusZone];
    if (!spec || !box) return;
    const corners = zoneCorners(spec, box).map((p) => new THREE.Vector3(...p));
    const quad = new THREE.Box3().setFromPoints(corners);
    const radius = Math.max(0.45, quad.getSize(new THREE.Vector3()).length() * 0.5 * 1.15);
    const anchor = zoneAnchor(spec, box, 0.5, 0.5);
    const outward = new THREE.Vector3(...anchor.dir).negate();
    const target = placeOnCar(car, boxes, focusZone, 0.5, 0.5)?.point ?? quad.getCenter(new THREE.Vector3());
    const d = THREE.MathUtils.clamp(fitDistance(radius, camera, size.width, size.height), 1.6, fitRef.current * 1.2);
    onFocus();
    flyTo(controlsRef.current, poseFromOutside(target, outward, d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusZone, boxes]);
}
