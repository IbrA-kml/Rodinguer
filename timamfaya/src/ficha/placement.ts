import type { ZoneSpec } from './zones';

export type Vec3 = [number, number, number];
/** Axis-aligned box in the viewer's vehicle frame (+X left, +Y up, +Z front). */
export interface BoxLike { min: Vec3; max: Vec3 }

/** Where to start a ray and which way to shoot it to land (zona, u, v) on the bodywork. */
export interface ZoneAnchor {
  /** Point on the zone's outer box face, pushed slightly outside the box. */
  point: Vec3;
  /** Unit direction pointing INTO the car (raycast along it from `point`). */
  dir: Vec3;
}

/** Corners [u0v0, u1v0, u0v1, u1v1] of the zone on its host box face (ia360/CONTRATO.md order). */
export function zoneCorners(_spec: ZoneSpec, _box: BoxLike): [Vec3, Vec3, Vec3, Vec3] {
  throw new Error('TODO: implemented by the data module');
}

/** Bilinear (u, v) inside the zone corners + inward ray direction. u, v are clamped to [0, 1]. */
export function zoneAnchor(_spec: ZoneSpec, _box: BoxLike, _u: number, _v: number): ZoneAnchor {
  throw new Error('TODO: implemented by the data module');
}
