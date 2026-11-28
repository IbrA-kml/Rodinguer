import type { ZoneSpec } from './zones';

export type Vec3 = [number, number, number];
/** Axis-aligned box in the viewer's vehicle frame (+X driver's left, +Y up, +Z front). */
export interface BoxLike { min: Vec3; max: Vec3 }

/** Where to start a ray and which way to shoot it to land (zona, u, v) on the bodywork. */
export interface ZoneAnchor {
  /** Point on the zone's outer box face, pushed slightly outside the box. */
  point: Vec3;
  /** Unit direction pointing INTO the car (raycast along it from `point`). */
  dir: Vec3;
}

const clamp01 = (t: number) => (Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0.5);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (p: Vec3, q: Vec3, t: number): Vec3 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];

/**
 * `spec.zCrop` is NOT applied here: cropping an axis-aligned box cannot isolate the rear
 * window from the shared glass mesh. The viewer must build the host box from the host's
 * VERTICES whose z lies inside the crop slice (`zCropSlice`) and pass that box in.
 */
export function zCropSlice(spec: ZoneSpec, fullBox: BoxLike): [number, number] | null {
  if (!spec.zCrop) return null;
  const [a, b] = spec.zCrop;
  return [lerp(fullBox.min[2], fullBox.max[2], a), lerp(fullBox.min[2], fullBox.max[2], b)];
}

/** Maps zone-local (u, v) ∈ [0,1]² to the host box face, honouring uRange / vRange. */
function facePoint(spec: ZoneSpec, box: BoxLike, u: number, v: number): Vec3 {
  const { min, max } = box;
  const [u0, u1] = spec.uRange ?? [0, 1];
  const [v0, v1] = spec.vRange ?? [0, 1];
  const U = lerp(u0, u1, u);
  const V = lerp(v0, v1, v);
  const xLeftToRight = lerp(max[0], min[0], U); // u 0 = car's left (+X)
  const yUp = lerp(min[1], max[1], V);
  const zFrontToRear = (t: number) => lerp(max[2], min[2], t); // 0 = front (+Z)
  switch (spec.axis) {
    case 'lateral_left': return [max[0], yUp, zFrontToRear(U)];
    case 'lateral_right': return [min[0], yUp, zFrontToRear(U)];
    case 'front': return [xLeftToRight, yUp, max[2]];
    case 'rear': return [xLeftToRight, yUp, min[2]];
    case 'top': return [xLeftToRight, max[1], zFrontToRear(V)];
  }
}

const INWARD: Record<ZoneSpec['axis'], Vec3> = {
  lateral_left: [-1, 0, 0],
  lateral_right: [1, 0, 0],
  front: [0, 0, -1],
  rear: [0, 0, 1],
  top: [0, -1, 0],
};

/** Corners [u0v0, u1v0, u0v1, u1v1] of the zone on its host box face (ia360/CONTRATO.md order). */
export function zoneCorners(spec: ZoneSpec, box: BoxLike): [Vec3, Vec3, Vec3, Vec3] {
  return [facePoint(spec, box, 0, 0), facePoint(spec, box, 1, 0), facePoint(spec, box, 0, 1), facePoint(spec, box, 1, 1)];
}

/** Bilinear (u, v) inside the zone corners + inward ray direction. u, v are clamped to [0, 1]. */
export function zoneAnchor(spec: ZoneSpec, box: BoxLike, u: number, v: number, margin = 0.05): ZoneAnchor {
  const [a, b, c, d] = zoneCorners(spec, box);
  const uu = clamp01(u), vv = clamp01(v);
  const p = lerp3(lerp3(a, b, uu), lerp3(c, d, uu), vv);
  const dir = INWARD[spec.axis];
  return { point: [p[0] - dir[0] * margin, p[1] - dir[1] * margin, p[2] - dir[2] * margin], dir };
}
