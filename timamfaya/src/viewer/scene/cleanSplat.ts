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
 *  3. light correction: pulled 30 % towards the surface, own rotation kept, needles tamed
 *     plane; the two in-plane axes are clamped to [MIN_SCALE, MAX_SCALE] with anisotropy
 *     ≤ MAX_ANISO and the axis along the normal becomes thin (a disc lying on the paint).
 * Output: a new antimatter15 .splat IN THE VIEWER FRAME (identity transform), ≤ MAX_KEEP
 * gaussians. One-shot, time-sliced (≤ SLICE_MS per chunk), abortable.
 */

/** antimatter15 .splat row: 3×f32 position, 3×f32 scale, 4×u8 RGBA, 4×u8 rotation (w, x, y, z). */
const ROW_BYTES = 32;
/** Gaussians fainter than this (0–255) are floaters / fuzz. */
const MIN_ALPHA = 12;
/** Below this height (metres) a gaussian is ground under the car. */
const GROUND_Y = 0.02;
/** Farther than this from the object's surface (metres): not the car. */
const MAX_DIST = 0.45; // car.splat is already cut to the car: only far floaters go (a generic template must not crop the real car)
/** Any axis larger than this (metres) in the raw splat: a smear, not worth fixing. */
const DROP_SCALE = 0.3;
/** Snap target sits this far outside the surface (metres). */
const NORMAL_OFFSET = 0.003;
/** Budget of the cleaned splat (phones). Above it, the least important gaussians go. */
const MAX_KEEP = 60_000;
/** Above this many gaussians the splat is shown untouched (high-quality precomputed). */
const LARGE_SPLAT = 80_000;
/** Gaussians sampled for the hole mask / appear animation in that mode. */
const SAMPLE_POINTS = 60_000;
/** Share of the way each gaussian is pulled towards the object surface (light correction). */
const SNAP_SHARE = 0.3;
/** Needle taming: longest axis ≤ NEEDLE_RATIO × middle axis and ≤ NEEDLE_MAX (m). */
const NEEDLE_RATIO = 5;
const NEEDLE_MAX = 0.1;
/** Needles longer than this AND this many times their width are dropped (streaks). */
const NEEDLE_DROP_LEN = 0.06;
const NEEDLE_DROP_RATIO = 8;
/** ICP: residuals farther than this are ignored; total shift capped (metres). */
const ICP_MAX = 0.15;
const ICP_MAX_SHIFT = 0.25;
/** Time slice before yielding back to the browser (ms). */
const SLICE_MS = 8;

export interface CleanResult {
  /** antimatter15 .splat bytes, viewer frame. */
  buffer: ArrayBuffer;
  /** Kept gaussian centres (viewer frame, xyz…) and opacities 0–1: where the real skin exists. */
  centers: Float32Array;
  alphas: Float32Array;
  /** Kept gaussian colours (sRGB bytes, rgb…) — the appear animation draws them as points. */
  colors: Uint8Array;
  /** Fine alignment applied to the splat (metres, viewer frame). */
  offset: [number, number, number];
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

  // ---- fine alignment (ICP, translation only): the box-based fit can be off by a few cm ----
  // Median residual (closest surface point − gaussian) on a sample of opaque gaussians, 4 rounds.
  const offset = new THREE.Vector3();
  {
    const sample: THREE.Vector3[] = [];
    const stride = Math.max(1, Math.floor(total / 3000));
    for (let i = 0; i < total; i += stride) {
      if (u8[i * ROW_BYTES + 27] < 80) continue;
      const f = i * 8;
      const x0 = f32[f], y0 = f32[f + 1], z0 = f32[f + 2];
      if (!(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(z0))) continue;
      const v = new THREE.Vector3(e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12], e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13], e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]);
      if (v.y > GROUND_Y && union.containsPoint(v)) sample.push(v);
    }
    const hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 } as HitPointInfo;
    const loc = new THREE.Vector3(), w = new THREE.Vector3(), cp = new THREE.Vector3(), q0 = new THREE.Vector3();
    for (let round = 0; round < 4 && sample.length > 100; round++) {
      const rx: number[] = [], ry: number[] = [], rz: number[] = [];
      for (const v of sample) {
        q0.copy(v).add(offset);
        let bd = Infinity;
        for (const sm of list) {
          if (!sm.box.containsPoint(q0)) continue;
          loc.copy(q0).applyMatrix4(sm.inv);
          const h = sm.bvh.closestPointToPoint(loc, hit, 0, sm.localThr);
          if (!h) continue;
          w.copy(h.point).applyMatrix4(sm.matrix);
          const d = w.distanceTo(q0);
          if (d < bd) { bd = d; cp.copy(w); }
        }
        if (bd < ICP_MAX) { rx.push(cp.x - q0.x); ry.push(cp.y - q0.y); rz.push(cp.z - q0.z); }
      }
      if (rx.length < 50) break;
      const med = (a: number[]) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
      offset.x += clamp(med(rx), -0.05, 0.05);
      offset.y += clamp(med(ry), -0.03, 0.03);
      offset.z += clamp(med(rz), -0.05, 0.05);
      await yieldToBrowser();
      throwIfAborted(signal);
    }
    offset.clampLength(0, ICP_MAX_SHIFT);
  }

  // ---- LARGE splats (high-quality precomputed reconstructions): keep every gaussian ----
  // The backend's car.splat is already cut to the car (camera consensus, no ground); per-gaussian
  // snapping would cost seconds and only blur detail. Transform + ICP shift into the viewer
  // frame, untouched otherwise; a sample feeds the hole mask and the appear animation.
  if (total > LARGE_SPLAT) {
    const out = new ArrayBuffer(total * ROW_BYTES);
    const of32 = new Float32Array(out);
    const ou8 = new Uint8Array(out);
    const enc = (x: number) => clamp(Math.round(x * 128 + 128), 0, 255);
    const sampleStep = Math.max(1, Math.floor(total / SAMPLE_POINTS));
    const nS = Math.ceil(total / sampleStep);
    const centers = new Float32Array(nS * 3), alphas = new Float32Array(nS), colors = new Uint8Array(nS * 3);
    let m = 0, kept = 0;
    const q = new THREE.Quaternion();
    let slice = performance.now();
    for (let i = 0; i < total; i++) {
      if ((i & 4095) === 0 && performance.now() - slice > SLICE_MS) {
        onProgress?.(i / total);
        await yieldToBrowser();
        throwIfAborted(signal);
        slice = performance.now();
      }
      const f = i * 8, row = i * ROW_BYTES;
      const x0 = f32[f], y0 = f32[f + 1], z0 = f32[f + 2];
      if (!(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(z0))) continue;
      const px = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12] + offset.x;
      const py = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13] + offset.y;
      const pz = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14] + offset.z;
      if (py < GROUND_Y) continue;
      const o = kept * 8, ob = kept * ROW_BYTES;
      of32[o] = px; of32[o + 1] = py; of32[o + 2] = pz;
      of32[o + 3] = f32[f + 3] * ts; of32[o + 4] = f32[f + 4] * ts; of32[o + 5] = f32[f + 5] * ts;
      ou8[ob + 24] = u8[row + 24]; ou8[ob + 25] = u8[row + 25]; ou8[ob + 26] = u8[row + 26]; ou8[ob + 27] = u8[row + 27];
      q.set((u8[row + 29] - 128) / 128, (u8[row + 30] - 128) / 128, (u8[row + 31] - 128) / 128, (u8[row + 28] - 128) / 128);
      if (q.lengthSq() < 1e-8) q.identity();
      q.normalize().premultiply(tq);
      ou8[ob + 28] = enc(q.w); ou8[ob + 29] = enc(q.x); ou8[ob + 30] = enc(q.y); ou8[ob + 31] = enc(q.z);
      if (i % sampleStep === 0 && m < nS && u8[row + 27] >= MIN_ALPHA) {
        centers[m * 3] = px; centers[m * 3 + 1] = py; centers[m * 3 + 2] = pz;
        alphas[m] = u8[row + 27] / 255;
        colors[m * 3] = u8[row + 24]; colors[m * 3 + 1] = u8[row + 25]; colors[m * 3 + 2] = u8[row + 26];
        m++;
      }
      kept++;
    }
    onProgress?.(1);
    return { buffer: out.slice(0, kept * ROW_BYTES), total, kept, centers: centers.subarray(0, m * 3), alphas: alphas.subarray(0, m), colors: colors.subarray(0, m * 3), offset: [offset.x, offset.y, offset.z] };
  }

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
  const q = new THREE.Quaternion();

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
    p.set(e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12], e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13], e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]).add(offset);
    if (p.y < GROUND_Y) continue; // outside the template's box: kept, just not pulled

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
    // car.splat is already cut to the car by the backend (verified: it removes ground and
    // background, almost nothing of the car). Never crop by distance to a (possibly generic)
    // template here: gaussians far from it are kept as they are, just not pulled.
    if (!bestMesh) {
      const o3k = kept * 3, o4k = kept * 4;
      outPos[o3k] = p.x; outPos[o3k + 1] = p.y; outPos[o3k + 2] = p.z;
      q.set((u8[row + 29] - 128) / 128, (u8[row + 30] - 128) / 128, (u8[row + 31] - 128) / 128, (u8[row + 28] - 128) / 128);
      if (q.lengthSq() < 1e-8) q.identity();
      q.normalize().premultiply(tq);
      const scK = [s0, s1, s2].sort((a, b) => b - a);
      if (scK[0] > NEEDLE_DROP_LEN && scK[0] > NEEDLE_DROP_RATIO * scK[1]) continue;
      outScale[o3k] = s0; outScale[o3k + 1] = s1; outScale[o3k + 2] = s2;
      outRot[o4k] = q.x; outRot[o4k + 1] = q.y; outRot[o4k + 2] = q.z; outRot[o4k + 3] = q.w;
      outRgba[o4k] = u8[row + 24]; outRgba[o4k + 1] = u8[row + 25]; outRgba[o4k + 2] = u8[row + 26]; outRgba[o4k + 3] = alpha;
      importance[kept] = (alpha / 255) * s0 * s1;
      kept++;
      continue;
    }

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

    // ---- LIGHT correction (the reconstruction is the texture; the object only corrects) ----
    // Pull SNAP_SHARE of the way towards the surface (+ a tiny lift) — never flatten or reorient.
    const o3 = kept * 3;
    tmpA.copy(best).addScaledVector(n, NORMAL_OFFSET); // target on the surface
    outPos[o3] = p.x + SNAP_SHARE * (tmpA.x - p.x);
    outPos[o3 + 1] = p.y + SNAP_SHARE * (tmpA.y - p.y);
    outPos[o3 + 2] = p.z + SNAP_SHARE * (tmpA.z - p.z);
    // Keep the gaussian's own rotation (into the viewer frame) and size; only tame needles:
    // the longest axis may not exceed NEEDLE_RATIO × the middle one, nor NEEDLE_MAX.
    q.set((u8[row + 29] - 128) / 128, (u8[row + 30] - 128) / 128, (u8[row + 31] - 128) / 128, (u8[row + 28] - 128) / 128);
    if (q.lengthSq() < 1e-8) q.identity();
    q.normalize().premultiply(tq);
    const sc = [s0, s1, s2];
    const order3 = [0, 1, 2].sort((a, b) => sc[b] - sc[a]);
    const big = order3[0], mid = order3[1];
    // Extreme needles (unobserved roof/glass streaks) go; milder ones are shortened.
    if (sc[big] > NEEDLE_DROP_LEN && sc[big] > NEEDLE_DROP_RATIO * sc[mid]) continue;
    sc[big] = Math.min(sc[big], NEEDLE_RATIO * sc[mid], NEEDLE_MAX);
    const e1 = sc[big], e2 = sc[mid];
    outScale[o3] = sc[0];
    outScale[o3 + 1] = sc[1];
    outScale[o3 + 2] = sc[2];
    const o4 = kept * 4;
    outRot[o4] = q.x; outRot[o4 + 1] = q.y; outRot[o4 + 2] = q.z; outRot[o4 + 3] = q.w;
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
  const centers = new Float32Array(order.length * 3);
  const alphas = new Float32Array(order.length);
  const colors = new Uint8Array(order.length * 3);
  for (let j = 0; j < order.length; j++) {
    const k = order[j];
    colors[j * 3] = outRgba[k * 4]; colors[j * 3 + 1] = outRgba[k * 4 + 1]; colors[j * 3 + 2] = outRgba[k * 4 + 2];
    centers[j * 3] = outPos[k * 3]; centers[j * 3 + 1] = outPos[k * 3 + 1]; centers[j * 3 + 2] = outPos[k * 3 + 2];
    alphas[j] = outRgba[k * 4 + 3] / 255;
  }
  return { buffer: out, total, kept: order.length, centers, alphas, colors, offset: [offset.x, offset.y, offset.z] };
}
