import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { SplatTransform } from '../contract';
import { normalizeTowards, smoothOnMesh } from './bakeColors';
import { ensureBvh } from './useTemplateCar';

/**
 * Colour from the video frames: projects every vertex of the visible car into the ~16 texture
 * frames of the reconstruction (`sfm.json`: `cameras[i].tex` + `intrinsics`, LIVE_CONTRACT.md),
 * keeps the cameras that actually see it (BVH visibility ray), and averages their colours
 * weighted by facing angle, distance and distance to the image border. Then the "car, not a
 * smear" post-process of bakeColors.ts, on body-paint vertices only. One-shot, time-sliced.
 */

export interface TexIntrinsics {
  model: string;
  width: number;
  height: number;
  f: number;
  cx: number;
  cy: number;
  k?: number;
}

export interface TexSfm {
  intrinsics: TexIntrinsics;
  cameras: Array<{ p: [number, number, number]; q: [number, number, number, number]; tex: string }>;
}

/** What gets painted. Arrays are aligned with `meshes`. */
export interface BakeTarget {
  meshes: THREE.Mesh[];
  /** Per vertex 1 = body paint. null = every vertex is paint (the sedan's paint meshes). */
  paint: Array<Uint8Array | null>;
  /** Template base colour (linear RGB) kept on non-paint vertices. null = none. */
  base: Array<Float32Array | null>;
  /** Everything that can hide a vertex from a camera (BVH built on demand). */
  occluders: THREE.Mesh[];
}

export interface ColorBake {
  /** Linear RGB per vertex, aligned with BakeTarget.meshes. */
  colors: Float32Array[];
  dominant: THREE.Color;
  /** Fraction of paint vertices seen by at least one frame (or near gaussians). */
  coverage: number;
  source: 'frames' | 'splat';
}

/** Fewer usable frames than this → not worth it, use the splat bake. */
const MIN_TEX_CAMERAS = 3;
/** Ignore projections within this fraction of the image border. */
const EDGE_MARGIN = 0.02;
/** Weight ramps from 0 at the margin to 1 at this fraction of the short side. */
const EDGE_FALLOFF = 0.12;
/** Visibility rays start this far off the surface (metres). */
const RAY_LIFT = 0.01;
/** Below this facing cosine the frame sees the surface edge-on: useless. */
const MIN_COS = 0.08;
/** Weight of the dominant-colour prior (frame weights are ~cos²/d², i.e. 0.02–0.25 each). */
const PRIOR_WEIGHT = 0.015;
/** A paint vertex with at least this much frame weight counts as "seen". */
const SEEN_WEIGHT = 0.01;
/** Reference distance² for the frame weight (m²). */
const REF_DIST2 = 9;
/** Gentler than the splat bake: the frames are sharper and better registered. */
const NORMALIZE_TAU = 0.085;
const SMOOTH_ITERS = 5;
const SLICE_MS = 8;

const srgbToLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const LUT = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
}

/** Loads sfm.json and returns its texture cameras, or null when the run has none (older runs). */
export async function fetchTexSfm(url: string, signal?: AbortSignal): Promise<TexSfm | null> {
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const j = (await res.json()) as { intrinsics?: Partial<TexIntrinsics>; cameras?: Array<{ p?: unknown; q?: unknown; tex?: unknown }> };
  const it = j.intrinsics;
  if (!it || !(Number(it.f) > 0) || !(Number(it.width) > 0) || !(Number(it.height) > 0)) return null;
  const cams = (j.cameras ?? []).filter(
    (c): c is TexSfm['cameras'][number] =>
      typeof c.tex === 'string' && !!c.tex && Array.isArray(c.p) && c.p.length === 3 && Array.isArray(c.q) && c.q.length === 4,
  );
  if (cams.length < MIN_TEX_CAMERAS) return null;
  return {
    intrinsics: {
      model: String(it.model ?? 'SIMPLE_RADIAL'),
      width: Number(it.width),
      height: Number(it.height),
      f: Number(it.f),
      cx: Number(it.cx ?? Number(it.width) / 2),
      cy: Number(it.cy ?? Number(it.height) / 2),
      k: Number(it.k ?? 0) || 0,
    },
    cameras: cams,
  };
}

interface Frame {
  /** Camera centre (viewer frame). */
  c: THREE.Vector3;
  /** Column-major rotation camera → viewer (R_v); d = R_vᵀ (V − C). */
  r: number[];
  img: ImageData;
  /** Intrinsics pixel → image pixel. */
  sx: number;
  sy: number;
}

async function loadImage(url: string, signal?: AbortSignal): Promise<ImageData | null> {
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    throwIfAborted(signal);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !canvas.width || !canvas.height) return null;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    return null; // a missing frame just means one camera fewer
  }
}

/** Bilinear sample (linear RGB) at image pixel (u, v), added to acc with weight w. */
function sampleInto(img: ImageData, u: number, v: number, w: number, acc: Float32Array, o: number) {
  const W = img.width, H = img.height, d = img.data;
  const x = Math.min(W - 1.001, Math.max(0, u - 0.5));
  const y = Math.min(H - 1.001, Math.max(0, v - 0.5));
  const x0 = x | 0, y0 = y | 0;
  const fx = x - x0, fy = y - y0;
  const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
  for (let c = 0; c < 3; c++) {
    const val = LUT[d[i00 + c]] * w00 + LUT[d[i10 + c]] * w10 + LUT[d[i01 + c]] * w01 + LUT[d[i11 + c]] * w11;
    acc[o + c] += val * w;
  }
}

function median(values: Float32Array, n: number): number {
  if (!n) return 0;
  return values.slice(0, n).sort()[n >> 1];
}

/**
 * Bakes the frame colours onto `target.meshes` (their current world matrices).
 * `texUrl` resolves a `tex/fNNNN.jpg` path of sfm.json.
 */
export async function bakeFrameColors(
  sfm: TexSfm,
  texUrl: (rel: string) => string,
  transform: SplatTransform,
  target: BakeTarget,
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
): Promise<ColorBake> {
  // ---- cameras in the viewer frame ----
  const qt = new THREE.Quaternion(...transform.quaternion).normalize();
  const tp = new THREE.Vector3(...transform.position);
  const imgs = await Promise.all(sfm.cameras.map((c) => loadImage(texUrl(c.tex), signal)));
  throwIfAborted(signal);
  const intr = sfm.intrinsics;
  const frames: Frame[] = [];
  const m3 = new THREE.Matrix3();
  const m4 = new THREE.Matrix4();
  sfm.cameras.forEach((cam, i) => {
    const img = imgs[i];
    if (!img) return;
    const [w, x, y, z] = cam.q;
    const qv = qt.clone().multiply(new THREE.Quaternion(x, y, z, w).normalize());
    m3.setFromMatrix4(m4.makeRotationFromQuaternion(qv));
    const c = new THREE.Vector3(...cam.p).multiplyScalar(transform.scale).applyQuaternion(qt).add(tp);
    frames.push({ c, r: [...m3.elements], img, sx: img.width / intr.width, sy: img.height / intr.height });
  });
  if (frames.length < MIN_TEX_CAMERAS) throw new Error('massa pocs fotogrames de textura');

  // ---- visibility: occluders with BVH + their inverse world matrices ----
  const occ = target.occluders.map((mesh) => {
    ensureBvh(mesh);
    return { bvh: (mesh.geometry as THREE.BufferGeometry & { boundsTree: MeshBVH }).boundsTree, inv: mesh.matrixWorld.clone().invert() };
  });
  const ray = new THREE.Ray();
  const lo = new THREE.Vector3();
  const lc = new THREE.Vector3();
  const occluded = (from: THREE.Vector3, to: THREE.Vector3): boolean => {
    for (const { bvh, inv } of occ) {
      lo.copy(from).applyMatrix4(inv);
      lc.copy(to).applyMatrix4(inv);
      ray.origin.copy(lo);
      ray.direction.subVectors(lc, lo);
      const len = ray.direction.length();
      if (len < 1e-6) continue;
      ray.direction.multiplyScalar(1 / len);
      if (bvh.raycastFirst(ray, THREE.DoubleSide, 0, len)) return true;
    }
    return false;
  };

  const W = intr.width, H = intr.height, f = intr.f, k = intr.k ?? 0;
  const minU = EDGE_MARGIN * W, maxU = (1 - EDGE_MARGIN) * W, minV = EDGE_MARGIN * H, maxV = (1 - EDGE_MARGIN) * H;
  const fall = EDGE_FALLOFF * Math.min(W, H);

  let total = 0;
  for (const mesh of target.meshes) total += mesh.geometry.getAttribute('position')?.count ?? 0;
  let done = 0;

  // ---- pass 1: weighted colour sums ----
  const dbg = { frames: frames.length, verts: 0, paintVerts: 0, cos: 0, front: 0, img: 0, vis: 0 };
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const lifted = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const sums: Array<{ rgb: Float32Array; w: Float32Array }> = [];
  let sliceStart = performance.now();
  for (let mi = 0; mi < target.meshes.length; mi++) {
    const mesh = target.meshes[mi];
    const pos = mesh.geometry.getAttribute('position');
    const nAttr = mesh.geometry.getAttribute('normal');
    const count = pos?.count ?? 0;
    const rgb = new Float32Array(count * 3);
    const wsum = new Float32Array(count);
    sums.push({ rgb, w: wsum });
    if (!pos || !nAttr) { done += count; continue; }
    const paint = target.paint[mi];
    const matrix = mesh.matrixWorld;
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < count; i++) {
      if ((i & 63) === 0 && performance.now() - sliceStart > SLICE_MS) {
        onProgress?.(total ? (done + i) / total : 0);
        await yieldToBrowser();
        throwIfAborted(signal);
        sliceStart = performance.now();
      }
      dbg.verts++;
      if (paint && !paint[i]) continue; // non-paint keeps the template look
      dbg.paintVerts++;
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(matrix);
      nrm.set(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i)).applyMatrix3(normalMatrix).normalize();
      for (const fr of frames) {
        const wx = v.x - fr.c.x, wy = v.y - fr.c.y, wz = v.z - fr.c.z;
        const dist2 = wx * wx + wy * wy + wz * wz;
        const dist = Math.sqrt(dist2);
        // |n · (C − V)| / |C − V| — Sketchfab-style models often have inward or mixed normals;
        // which side faces the camera is decided by the occlusion ray, not by the normal's sign.
        const cos = Math.abs(nrm.x * wx + nrm.y * wy + nrm.z * wz) / dist;
        if (cos < MIN_COS) continue;
        dbg.cos++;
        const e = fr.r;
        const dz = e[6] * wx + e[7] * wy + e[8] * wz;
        if (dz <= 0.05) continue;
        dbg.front++;
        const xp = (e[0] * wx + e[1] * wy + e[2] * wz) / dz;
        const yp = (e[3] * wx + e[4] * wy + e[5] * wz) / dz;
        const rad = 1 + k * (xp * xp + yp * yp);
        const u = f * xp * rad + intr.cx;
        const vv = f * yp * rad + intr.cy;
        if (u < minU || u > maxU || vv < minV || vv > maxV) continue;
        dbg.img++;
        const edge = Math.min(1, Math.min(u - minU, maxU - u, vv - minV, maxV - vv) / fall);
        // cos² × (3 m / d)²: real walk-arounds film from 4–5 m, plain 1/d² put every frame
        // under SEEN_WEIGHT ("no frame sees the body").
        const wt = cos * cos * (REF_DIST2 / dist2) * edge * edge * (3 - 2 * edge);
        if (wt <= 1e-5) continue;
        // Start the visibility ray just off the surface TOWARDS the camera (never inside the car).
        lifted.set(v.x - (wx / dist) * RAY_LIFT, v.y - (wy / dist) * RAY_LIFT, v.z - (wz / dist) * RAY_LIFT);
        if (occluded(lifted, fr.c)) continue;
        dbg.vis++;
        sampleInto(fr.img, u * fr.sx, vv * fr.sy, wt, rgb, i * 3);
        wsum[i] += wt;
      }
    }
    done += count;
  }
  onProgress?.(1);

  // ---- dominant body colour: per-channel median of the seen paint vertices ----
  let paintTotal = 0, seen = 0;
  for (let mi = 0; mi < sums.length; mi++) {
    const { w } = sums[mi];
    const paint = target.paint[mi];
    for (let i = 0; i < w.length; i++) {
      if (paint && !paint[i]) continue;
      paintTotal++;
      if (w[i] >= SEEN_WEIGHT) seen++;
    }
  }
  console.info('[timamfaya] frame bake stats', JSON.stringify({ ...dbg, paintTotal, seen }));
  if (!seen) throw new Error('cap fotograma veu la carrosseria ' + JSON.stringify(dbg));
  const step = Math.max(1, Math.floor(seen / 20000));
  const cap = Math.ceil(seen / step) + 1;
  const rs = new Float32Array(cap), gs = new Float32Array(cap), bs = new Float32Array(cap);
  let m = 0, c = 0;
  for (const { rgb, w } of sums) {
    for (let i = 0; i < w.length; i++) {
      if (w[i] < SEEN_WEIGHT) continue;
      if (c++ % step || m >= cap) continue;
      rs[m] = rgb[i * 3] / w[i]; gs[m] = rgb[i * 3 + 1] / w[i]; bs[m] = rgb[i * 3 + 2] / w[i];
      m++;
    }
  }
  const dominant = new THREE.Color().setRGB(median(rs, m), median(gs, m), median(bs, m), THREE.LinearSRGBColorSpace);

  // ---- pass 2: final colours ----
  const colors: Float32Array[] = [];
  for (let mi = 0; mi < sums.length; mi++) {
    const { rgb, w } = sums[mi];
    const paint = target.paint[mi];
    const base = target.base[mi];
    const out = new Float32Array(rgb.length);
    for (let i = 0; i < w.length; i++) {
      const o = i * 3;
      if (paint && !paint[i]) {
        // Glass, tyres, lamps: the template's own look (no reflections smeared on them).
        if (base) { out[o] = base[o]; out[o + 1] = base[o + 1]; out[o + 2] = base[o + 2]; }
        else { out[o] = dominant.r; out[o + 1] = dominant.g; out[o + 2] = dominant.b; }
        continue;
      }
      // Weak prior on the body colour: unseen paint (roof, underside) gets the body colour.
      const den = w[i] + PRIOR_WEIGHT;
      out[o] = (rgb[o] + PRIOR_WEIGHT * dominant.r) / den;
      out[o + 1] = (rgb[o + 1] + PRIOR_WEIGHT * dominant.g) / den;
      out[o + 2] = (rgb[o + 2] + PRIOR_WEIGHT * dominant.b) / den;
    }
    normalizeTowards(out, dominant, NORMALIZE_TAU, paint);
    smoothOnMesh(out, target.meshes[mi].geometry, paint, SMOOTH_ITERS);
    colors.push(out);
  }
  return { colors, dominant, coverage: paintTotal ? seen / paintTotal : 0, source: 'frames' };
}
