import * as THREE from 'three';
import type { HitPointInfo, MeshBVH } from 'three-mesh-bvh';
import type { SplatTransform } from '../contract';
import { ensureBvh } from './useTemplateCar';

/**
 * Splat CLEAN + SNAP: turns the raw Gaussian-Splatting reconstruction of the customer's car
 * into a skin that hugs the fitted car object (template or sedan, world space after fitting).
 *
 * For every gaussian (moved into the viewer frame with `align.splat_transform`):
 *  1. drop it when it is faint, ground, a huge blob, or farther than MAX_DIST from the
 *     object's surface (leaves, floaters, background, spikes sticking out);
 *  2. snap its centre onto the surface (closest point + normal × NORMAL_OFFSET, keeping only a
 *     small share of its original normal offset), so it sits just above the opaque object
 *     and never z-fights with it;
 *  3. de-spike + flatten: the gaussian's covariance is projected onto the surface tangent
 *     plane; the two in-plane axes are clamped to [MIN_SCALE, MAX_SCALE] with anisotropy
 *     ≤ MAX_ANISO and the axis along the normal becomes thin (a disc lying on the paint).
 * Output: a new antimatter15 .splat IN THE VIEWER FRAME (identity transform), ≤ MAX_KEEP
 * gaussians. One-shot, time-sliced (≤ SLICE_MS per chunk), abortable.
 */

/** antimatter15 .splat row: 3×f32 position, 3×f32 scale, 4×u8 RGBA, 4×u8 rotation (w, x, y, z). */
const ROW_BYTES = 32;
/** Gaussians fainter than this (0–255) are floaters / fuzz. */
const MIN_ALPHA = 30;
/** Below this height (metres) a gaussian is ground under the car. */
const GROUND_Y = 0.03;
/** Farther than this from the object's surface (metres): not the car. */
const MAX_DIST = 0.12;
/** Any axis larger than this (metres) in the raw splat: a smear, not worth fixing. */
const DROP_SCALE = 0.3;
/** Snapped centres sit this far outside the surface (metres): above the opaque object. */
const NORMAL_OFFSET = 0.003;
/** Share of the original offset (from the offset surface) kept after snapping (85 % snap). */
const KEEP_OFFSET = 0.15;
/** …but never more than this (metres) above the snapped position. */
const MAX_RESIDUAL = 0.01;
/** In-plane axis range after de-spiking (metres). */
const MIN_SCALE = 0.004;
const MAX_SCALE = 0.035;
/** Longest / shortest in-plane axis. */
const MAX_ANISO = 4;
/** Thickness along the normal: ≤ FLAT × the minor in-plane axis, ≥ MIN_THICK (metres). */
const FLAT = 0.35;
const MIN_THICK = 0.0015;
/** Budget of the cleaned splat (phones). Above it, the least important gaussians go. */
const MAX_KEEP = 30_000;
/** Time slice before yielding back to the browser (ms). */
const SLICE_MS = 8;

export interface CleanResult {
  /** antimatter15 .splat bytes, viewer frame. */
  buffer: ArrayBuffer;
  /** Gaussians in the input / output. */
  total: number;
  kept: number;
}

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
}

interface SurfaceMesh {
  bvh: MeshBVH;
  /** World box expanded by MAX_DIST: candidates only. */
  box: THREE.Box3;
  matrix: THREE.Matrix4;
  inv: THREE.Matrix4;
  normalMatrix: THREE.Matrix3;
  /** Search radius in the mesh's local units (covers MAX_DIST in world space). */
  localThr: number;
  pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  nrm: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
  index: THREE.BufferAttribute | null;
}

function prepareSurface(meshes: THREE.Mesh[]): { list: SurfaceMesh[]; union: THREE.Box3 } {
  const union = new THREE.Box3();
  const list: SurfaceMesh[] = [];
  const col = new THREE.Vector3();
  for (const mesh of meshes) {
    const geo = mesh.geometry as THREE.BufferGeometry & { boundsTree?: MeshBVH };
    const pos = geo.getAttribute('position');
    if (!pos || pos.count < 3) continue;
    ensureBvh(mesh);
    if (!geo.boundsTree) continue;
    mesh.updateWorldMatrix(true, false);
    const matrix = mesh.matrixWorld.clone();
    let minScale = Infinity;
    for (let k = 0; k < 3; k++) minScale = Math.min(minScale, col.setFromMatrixColumn(matrix, k).length());
    if (!Number.isFinite(minScale) || minScale < 1e-9) continue;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const box = (geo.boundingBox as THREE.Box3).clone().applyMatrix4(matrix).expandByScalar(MAX_DIST);
    union.union(box);
    list.push({
      bvh: geo.boundsTree,
      box,
      matrix,
      inv: matrix.clone().invert(),
      normalMatrix: new THREE.Matrix3().getNormalMatrix(matrix),
      localThr: MAX_DIST / minScale,
      pos,
      nrm: geo.getAttribute('normal') ?? null,
      index: geo.getIndex(),
    });
  }
  return { list, union };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Indices (ascending) of the `max` largest `importance[0..n)` — O(n) with a log histogram
 * instead of a full sort (no long frame on phones). Ties in the cut bin go by index order.
 */
function budget(importance: Float32Array, n: number, max: number): Uint32Array {
  if (n <= max) return Uint32Array.from({ length: n }, (_, k) => k);
  const BINS = 2048;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < n; k++) {
    const l = Math.log(importance[k] + 1e-12);
    if (l < lo) lo = l;
    if (l > hi) hi = l;
  }
  const span = Math.max(hi - lo, 1e-9);
  const binOf = (k: number) => Math.min(BINS - 1, Math.floor(((Math.log(importance[k] + 1e-12) - lo) / span) * BINS));
  const counts = new Uint32Array(BINS);
  for (let k = 0; k < n; k++) counts[binOf(k)]++;
  let cut = BINS - 1, above = 0;
  while (cut > 0 && above + counts[cut] < max) above += counts[cut--];
  let room = max - above; // taken from the cut bin
  const out = new Uint32Array(max);
  let m = 0;
  for (let k = 0; k < n && m < max; k++) {
    const b = binOf(k);
    if (b > cut || (b === cut && room-- > 0)) out[m++] = k;
  }
  return out.subarray(0, m);
}

/**
 * Cleans + snaps the splat at `url` onto `meshes` (their current world matrices).
 * `onProgress` gets 0–1 while the gaussians are processed.
 */
export async function cleanSplat(
  url: string,
  transform: SplatTransform,
  meshes: THREE.Mesh[],
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
): Promise<CleanResult> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Error ${res.status} baixant la reconstrucció`);
  const src = await res.arrayBuffer();
  throwIfAborted(signal);

  const { list, union } = prepareSurface(meshes);
  if (!list.length || union.isEmpty()) throw new Error('model sense superfície');

  const total = Math.floor(src.byteLength / ROW_BYTES);
  const f32 = new Float32Array(src, 0, total * (ROW_BYTES / 4));
  const u8 = new Uint8Array(src, 0, total * ROW_BYTES);

  // Recon → viewer: p' = T + R·(s·p), q' = R·q, scale' = s·scale.
  const ts = transform.scale;
  const tq = new THREE.Quaternion(...transform.quaternion).normalize();
  const tm = new THREE.Matrix4().compose(new THREE.Vector3(...transform.position), tq, new THREE.Vector3(ts, ts, ts));
  const e = tm.elements;

  // Kept gaussians (worst case: all of them).
  const outPos = new Float32Array(total * 3);
  const outScale = new Float32Array(total * 3);
  const outRot = new Float32Array(total * 4); // x, y, z, w
  const outRgba = new Uint8Array(total * 4);
  const importance = new Float32Array(total);
  let kept = 0;

  const p = new THREE.Vector3();
  const local = new THREE.Vector3();
  const hitInfo = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 } as HitPointInfo;
  const best = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const qOut = new THREE.Quaternion();

  let sliceStart = performance.now();
  for (let i = 0; i < total; i++) {
    if ((i & 127) === 0 && performance.now() - sliceStart > SLICE_MS) {
      onProgress?.(i / total);
      await yieldToBrowser();
      throwIfAborted(signal);
      sliceStart = performance.now();
    }
    const row = i * ROW_BYTES;
    const alpha = u8[row + 27];
    if (alpha < MIN_ALPHA) continue;
    const f = i * 8;
    const x0 = f32[f], y0 = f32[f + 1], z0 = f32[f + 2];
    const s0 = f32[f + 3] * ts, s1 = f32[f + 4] * ts, s2 = f32[f + 5] * ts;
    if (!(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(z0))) continue;
    if (!(s0 > 0 && s1 > 0 && s2 > 0) || Math.max(s0, s1, s2) > DROP_SCALE) continue;
    p.set(e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12], e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13], e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]);
    if (p.y < GROUND_Y || !union.containsPoint(p)) continue;

    // ---- closest point on the object (world space) ----
    let bestD = Infinity;
    let bestMesh: SurfaceMesh | null = null;
    let bestFace = -1;
    for (const sm of list) {
      if (!sm.box.containsPoint(p)) continue;
      local.copy(p).applyMatrix4(sm.inv);
      const hit = sm.bvh.closestPointToPoint(local, hitInfo, 0, sm.localThr);
      if (!hit) continue;
      wp.copy(hit.point).applyMatrix4(sm.matrix);
      const d = wp.distanceTo(p);
      if (d < bestD) {
        bestD = d;
        best.copy(wp);
        bestMesh = sm;
        bestFace = hit.faceIndex;
      }
    }
    if (!bestMesh || bestD > MAX_DIST) continue;

    // ---- surface normal at that face (vertex normals when present = what the lighting uses) ----
    const sm = bestMesh;
    const ia = sm.index ? sm.index.getX(bestFace * 3) : bestFace * 3;
    const ib = sm.index ? sm.index.getX(bestFace * 3 + 1) : bestFace * 3 + 1;
    const ic = sm.index ? sm.index.getX(bestFace * 3 + 2) : bestFace * 3 + 2;
    if (sm.nrm) {
      n.set(
        sm.nrm.getX(ia) + sm.nrm.getX(ib) + sm.nrm.getX(ic),
        sm.nrm.getY(ia) + sm.nrm.getY(ib) + sm.nrm.getY(ic),
        sm.nrm.getZ(ia) + sm.nrm.getZ(ib) + sm.nrm.getZ(ic),
      ).applyMatrix3(sm.normalMatrix);
    } else {
      tmpA.fromBufferAttribute(sm.pos, ia).applyMatrix4(sm.matrix);
      tmpB.fromBufferAttribute(sm.pos, ib).applyMatrix4(sm.matrix);
      tmpC.fromBufferAttribute(sm.pos, ic).applyMatrix4(sm.matrix);
      n.crossVectors(tmpB.sub(tmpA), tmpC.sub(tmpA));
    }
    if (n.lengthSq() < 1e-12) n.subVectors(p, best);
    if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
    n.normalize();

    // ---- snap: closest + n·(offset + small share of the original normal offset) + share of the tangential residual ----
    tmpA.subVectors(p, best); // original offset from the surface
    const dn = tmpA.dot(n);
    tmpA.addScaledVector(n, -dn); // tangential part (≈ 0 inside faces, non-zero at edges)
    const lift = NORMAL_OFFSET + clamp(KEEP_OFFSET * (dn - NORMAL_OFFSET), 0, MAX_RESIDUAL);
    const o3 = kept * 3;
    outPos[o3] = best.x + n.x * lift + KEEP_OFFSET * tmpA.x;
    outPos[o3 + 1] = best.y + n.y * lift + KEEP_OFFSET * tmpA.y;
    outPos[o3 + 2] = best.z + n.z * lift + KEEP_OFFSET * tmpA.z;

    // ---- covariance in the tangent frame: Σ = Σ_k s_k² r_k r_kᵀ (r_k = world axes of the gaussian) ----
    q.set((u8[row + 29] - 128) / 128, (u8[row + 30] - 128) / 128, (u8[row + 31] - 128) / 128, (u8[row + 28] - 128) / 128);
    if (q.lengthSq() < 1e-8) q.identity();
    q.normalize().premultiply(tq);
    const { x: qx, y: qy, z: qz, w: qw } = q;
    // Rotation matrix columns (local axes in world space).
    const r0x = 1 - 2 * (qy * qy + qz * qz), r0y = 2 * (qx * qy + qw * qz), r0z = 2 * (qx * qz - qw * qy);
    const r1x = 2 * (qx * qy - qw * qz), r1y = 1 - 2 * (qx * qx + qz * qz), r1z = 2 * (qy * qz + qw * qx);
    const r2x = 2 * (qx * qz + qw * qy), r2y = 2 * (qy * qz - qw * qx), r2z = 1 - 2 * (qx * qx + qy * qy);
    // Tangent basis (u, v) ⟂ n.
    if (Math.abs(n.y) < 0.9) u.set(0, 1, 0); else u.set(1, 0, 0);
    u.addScaledVector(n, -u.dot(n)).normalize();
    v.crossVectors(n, u);
    const v0 = s0 * s0, v1 = s1 * s1, v2 = s2 * s2;
    const au0 = u.x * r0x + u.y * r0y + u.z * r0z, au1 = u.x * r1x + u.y * r1y + u.z * r1z, au2 = u.x * r2x + u.y * r2y + u.z * r2z;
    const av0 = v.x * r0x + v.y * r0y + v.z * r0z, av1 = v.x * r1x + v.y * r1y + v.z * r1z, av2 = v.x * r2x + v.y * r2y + v.z * r2z;
    const an0 = n.x * r0x + n.y * r0y + n.z * r0z, an1 = n.x * r1x + n.y * r1y + n.z * r1z, an2 = n.x * r2x + n.y * r2y + n.z * r2z;
    const cuu = v0 * au0 * au0 + v1 * au1 * au1 + v2 * au2 * au2;
    const cvv = v0 * av0 * av0 + v1 * av1 * av1 + v2 * av2 * av2;
    const cuv = v0 * au0 * av0 + v1 * au1 * av1 + v2 * au2 * av2;
    const cnn = v0 * an0 * an0 + v1 * an1 * an1 + v2 * an2 * an2;
    // 2×2 eigen-decomposition: major axis angle θ in (u, v).
    const mid = 0.5 * (cuu + cvv);
    const rad = Math.sqrt(0.25 * (cuu - cvv) * (cuu - cvv) + cuv * cuv);
    const theta = 0.5 * Math.atan2(2 * cuv, cuu - cvv);
    let e1 = Math.sqrt(Math.max(mid + rad, 0));
    let e2 = Math.sqrt(Math.max(mid - rad, 0));
    // De-spike: clamp, then cap the anisotropy keeping the area (√(e1·e2) constant).
    e1 = clamp(e1, MIN_SCALE, MAX_SCALE);
    e2 = clamp(e2, MIN_SCALE, MAX_SCALE);
    if (e1 > MAX_ANISO * e2) {
      const g = Math.sqrt(e1 * e2);
      e1 = clamp(g * Math.sqrt(MAX_ANISO), MIN_SCALE, MAX_SCALE);
      e2 = clamp(e1 / MAX_ANISO, MIN_SCALE, MAX_SCALE);
      e1 = Math.min(e1, MAX_ANISO * e2);
    }
    const en = Math.min(Math.max(Math.sqrt(Math.max(cnn, 0)), MIN_THICK), Math.max(MIN_THICK, FLAT * e2));
    outScale[o3] = e1;
    outScale[o3 + 1] = e2;
    outScale[o3 + 2] = en;
    // New orientation: local x = major tangent axis, y = minor tangent axis, z = normal.
    const c = Math.cos(theta), s = Math.sin(theta);
    t1.set(c * u.x + s * v.x, c * u.y + s * v.y, c * u.z + s * v.z);
    t2.crossVectors(n, t1);
    basis.makeBasis(t1, t2, n);
    qOut.setFromRotationMatrix(basis).normalize();
    const o4 = kept * 4;
    outRot[o4] = qOut.x; outRot[o4 + 1] = qOut.y; outRot[o4 + 2] = qOut.z; outRot[o4 + 3] = qOut.w;
    outRgba[o4] = u8[row + 24]; outRgba[o4 + 1] = u8[row + 25]; outRgba[o4 + 2] = u8[row + 26]; outRgba[o4 + 3] = alpha;
    importance[kept] = (alpha / 255) * e1 * e2;
    kept++;
  }
  onProgress?.(1);

  // ---- budget: keep the MAX_KEEP most important (opacity × area) ----
  const order = budget(importance, kept, MAX_KEEP);
  await yieldToBrowser();
  throwIfAborted(signal);

  // ---- write the .splat (viewer frame) ----
  const out = new ArrayBuffer(order.length * ROW_BYTES);
  const of32 = new Float32Array(out);
  const ou8 = new Uint8Array(out);
  const enc = (x: number) => clamp(Math.round(x * 128 + 128), 0, 255);
  for (let j = 0; j < order.length; j++) {
    const k = order[j];
    const f = j * 8;
    of32[f] = outPos[k * 3]; of32[f + 1] = outPos[k * 3 + 1]; of32[f + 2] = outPos[k * 3 + 2];
    of32[f + 3] = outScale[k * 3]; of32[f + 4] = outScale[k * 3 + 1]; of32[f + 5] = outScale[k * 3 + 2];
    const b = j * ROW_BYTES;
    ou8[b + 24] = outRgba[k * 4]; ou8[b + 25] = outRgba[k * 4 + 1]; ou8[b + 26] = outRgba[k * 4 + 2]; ou8[b + 27] = outRgba[k * 4 + 3];
    // Rotation bytes: w, x, y, z.
    ou8[b + 28] = enc(outRot[k * 4 + 3]);
    ou8[b + 29] = enc(outRot[k * 4]);
    ou8[b + 30] = enc(outRot[k * 4 + 1]);
    ou8[b + 31] = enc(outRot[k * 4 + 2]);
  }
  return { buffer: out, total, kept: order.length };
}
