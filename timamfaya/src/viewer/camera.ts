import * as THREE from 'three';

/**
 * Camera presets and framing maths of the viewer.
 * Vehicle frame: +X = driver's LEFT, +Y up, +Z front.
 */

/** Orbit target of the whole car (roughly the centre of the body). */
export const CAR_TARGET = new THREE.Vector3(0, 0.62, 0);
/** Radius that must stay in frame when the whole car is shown. */
export const CAR_FIT_RADIUS = 2.75; // bounding sphere of the 4.5 m car + body-type scale margin

/** Preset views: direction from the car centre towards the camera. User-facing labels in Catalan. */
export const CAMERA_VIEWS = {
  inicial: { label: 'Inici', dir: [1.05, 0.55, 1.15] },
  frontal: { label: 'Davant', dir: [0, 0.18, 1] },
  trasera: { label: 'Darrere', dir: [0, 0.18, -1] },
  // Driver's left = +X.
  izquierda: { label: 'Esquerra', dir: [1, 0.12, 0] },
  derecha: { label: 'Dreta', dir: [-1, 0.12, 0] },
  superior: { label: 'Dalt', dir: [0, 1, 0.001] },
} as const satisfies Record<string, { label: string; dir: readonly [number, number, number] }>;

export type CameraView = keyof typeof CAMERA_VIEWS;
export const CAMERA_VIEW_KEYS = Object.keys(CAMERA_VIEWS) as CameraView[];

/** Distance at which a sphere of `radius` fits the narrowest side of the viewport. */
export function fitDistance(radius: number, camera: THREE.Camera, width: number, height: number): number {
  const cam = camera as THREE.PerspectiveCamera;
  const vfov = THREE.MathUtils.degToRad(cam.fov ?? 30);
  const aspect = height > 0 ? width / height : 1;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  return radius / Math.sin(Math.min(vfov, hfov) / 2);
}

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Pose that looks at `target` from outside along `outward`, slightly from above. */
export function poseFromOutside(target: THREE.Vector3, outward: THREE.Vector3, distance: number, lift = 0.28): CameraPose {
  const dir = outward.clone().normalize();
  // Lift the eye a little so we never look from under the car (polar angle is clamped anyway).
  if (Math.abs(dir.y) < 0.9) dir.y += lift;
  // Straight top-down views need a tiny forward component for a stable up vector.
  if (Math.abs(dir.x) < 1e-3 && Math.abs(dir.z) < 1e-3) dir.z = 0.05;
  dir.normalize();
  const position = target.clone().addScaledVector(dir, distance);
  position.y = Math.max(position.y, 0.15);
  return { position, target: target.clone() };
}

/** Pose of a preset view of the whole car. */
export function presetPose(view: CameraView, distance: number): CameraPose {
  const dir = new THREE.Vector3(...CAMERA_VIEWS[view].dir).normalize();
  return { position: CAR_TARGET.clone().addScaledVector(dir, distance), target: CAR_TARGET.clone() };
}
