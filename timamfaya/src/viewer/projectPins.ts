import { useMemo } from 'react';
import * as THREE from 'three';
import type { TemplateCar } from './scene/useTemplateCar';
import type { Placement } from './usePlacements';

/**
 * Damage zones only exist on the part-segmented sedan. With another template visible, pins are
 * placed on the (invisible, same-box) sedan as usual and then moved onto the template: a ray
 * from outside the car along the zone's inward direction, through the pin, onto the template.
 */

const SURFACE_OFFSET = 0.015;
/** Rays start this far outside the pin along the zone's outward direction (metres). */
const RAY_BACK = 2.5;
const RAY_FAR = 5;

const caster = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });
const normalMatrix = new THREE.Matrix3();
const tmp = new THREE.Vector3();

/** Nearest template vertex (world) to `p`: last resort when the ray misses (open templates). */
function nearestVertex(tpl: TemplateCar, p: THREE.Vector3): { point: THREE.Vector3; normal: THREE.Vector3 | null } | null {
  let best = Infinity;
  let point: THREE.Vector3 | null = null;
  let normal: THREE.Vector3 | null = null;
  for (const mesh of tpl.meshes) {
    const pos = mesh.geometry.getAttribute('position');
    const nAttr = mesh.geometry.getAttribute('normal');
    if (!pos) continue;
    const local = mesh.worldToLocal(p.clone());
    let bi = -1, bd = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - local.x, dy = pos.getY(i) - local.y, dz = pos.getZ(i) - local.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi < 0) continue;
    tmp.set(pos.getX(bi), pos.getY(bi), pos.getZ(bi)).applyMatrix4(mesh.matrixWorld);
    const dw = tmp.distanceToSquared(p);
    if (dw < best) {
      best = dw;
      point = tmp.clone();
      normal = nAttr
        ? new THREE.Vector3(nAttr.getX(bi), nAttr.getY(bi), nAttr.getZ(bi)).applyMatrix3(normalMatrix.getNormalMatrix(mesh.matrixWorld)).normalize()
        : null;
    }
  }
  return point ? { point, normal } : null;
}

export function projectOnTemplate(tpl: TemplateCar, p: Placement): Placement {
  const dir = p.outward.clone().negate();
  const origin = p.point.clone().addScaledVector(p.outward, RAY_BACK);
  caster.set(origin, dir);
  caster.far = RAY_FAR;
  const hit = caster.intersectObjects(tpl.meshes, false)[0];
  if (hit) {
    const normal = p.outward.clone();
    if (hit.face) {
      normalMatrix.getNormalMatrix(hit.object.matrixWorld);
      normal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
      if (normal.dot(dir) > 0) normal.negate();
    }
    return { point: hit.point.clone().addScaledVector(normal, SURFACE_OFFSET), normal, outward: p.outward, via: p.via };
  }
  const near = nearestVertex(tpl, p.point);
  if (!near) return p;
  const normal = near.normal && near.normal.dot(p.outward) > 0 ? near.normal : p.outward.clone();
  return { point: near.point.addScaledVector(normal, SURFACE_OFFSET), normal, outward: p.outward, via: p.via };
}

/**
 * Placements moved onto the visible template (identity when `tpl` is null, i.e. the sedan is
 * the visible car). `scaleKey` = the template's current scale (its world matrices).
 */
export function useProjectedPlacements(placements: Map<string, Placement>, tpl: TemplateCar | null, scaleKey: string): Map<string, Placement> {
  return useMemo(() => {
    if (!tpl) return placements;
    tpl.root.updateMatrixWorld(true);
    const out = new Map<string, Placement>();
    const byPlacement = new Map<Placement, Placement>(); // markers sharing (zona, u, v) share a placement
    for (const [id, p] of placements) {
      let q = byPlacement.get(p);
      if (!q) { q = projectOnTemplate(tpl, p); byPlacement.set(p, q); }
      out.set(id, q);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placements, tpl, scaleKey]);
}
