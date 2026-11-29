import * as THREE from 'three';
import type { SplatTransform } from '../contract';

/**
 * Colour baking: paints the clean generic car with the colours of the customer's own
 * Gaussian-Splatting reconstruction. For every vertex of the body-paint meshes (world space,
 * i.e. after the 4.5 m normalisation + body scale) we average the colour of the gaussians
 * within SEARCH_RADIUS, weighted by opacity and distance. One-shot, time-sliced so it never
 * blocks a frame for long.
 */

/** antimatter15 .splat row: 3×f32 position, 3×f32 scale, 4×u8 RGBA, 4×u8 rotation. */
const ROW_BYTES = 32;
/** Gaussians fainter than this (0–255) are floaters / fuzz: ignored. */
const MIN_ALPHA = 60;
/** Gaussians below this height are ground (the crop keeps a bit of floor under the car). */
const GROUND_Y = 0.05;
/** Uniform grid cell (metres). */
const CELL = 0.08;
/** Neighbourhood of a vertex (metres). */
const SEARCH_RADIUS = 0.13;
/**
 * Gaussians further than this BEHIND the vertex (against its normal) are not its surface
 * (e.g. seats seen through the windows). Some slack: the real body is not the generic one.
 */
const MAX_BEHIND = 0.09;
/** Prior strength of the dominant body colour: sparse neighbourhoods lean towards it. */
const PRIOR_WEIGHT = 0.15;
/** A vertex with at least this much weight counts as "covered" (median, coverage). */
const COVERED_WEIGHT = 0.3;
/** Time slice before yielding back to the browser (ms). */
const SLICE_MS = 8;

export interface BakeResult {
  /** Linear RGB per vertex (itemSize 3) for each baked mesh. */
  colors: Map<THREE.Mesh, Float32Array>;
  /** Dominant body colour (linear), the per-channel median of the covered vertices. */
  dominant: THREE.Color;
  /** Fraction of vertices with real neighbours (0–1). */
  coverage: number;
}

const srgbToLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const LUT = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
}

interface Cloud {
  n: number;
  pos: Float32Array;
  col: Float32Array;
  alpha: Float32Array;
}

/** Parses the .splat and moves the kept gaussians into the viewer frame, inside `bounds`. */
function parseSplat(buffer: ArrayBuffer, transform: SplatTransform, bounds: THREE.Box3): Cloud {
  const count = Math.floor(buffer.byteLength / ROW_BYTES);
  const f32 = new Float32Array(buffer, 0, count * (ROW_BYTES / 4));
  const u8 = new Uint8Array(buffer, 0, count * ROW_BYTES);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...transform.position),
    new THREE.Quaternion(...transform.quaternion).normalize(),
    new THREE.Vector3(transform.scale, transform.scale, transform.scale),
  );
  const e = m.elements;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const alpha = new Float32Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = u8[i * ROW_BYTES + 27];
    if (a <= MIN_ALPHA) continue;
    const f = i * 8;
    const x0 = f32[f], y0 = f32[f + 1], z0 = f32[f + 2];
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0)) continue;
    const x = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12];
    const y = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13];
    const z = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14];
    if (y < GROUND_Y) continue;
    if (x < bounds.min.x || y < bounds.min.y || z < bounds.min.z || x > bounds.max.x || y > bounds.max.y || z > bounds.max.z) continue;
    const c = i * ROW_BYTES + 24;
    pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
    col[n * 3] = LUT[u8[c]]; col[n * 3 + 1] = LUT[u8[c + 1]]; col[n * 3 + 2] = LUT[u8[c + 2]];
    alpha[n] = a / 255;
    n++;
  }
  return { n, pos, col, alpha };
}

/** Dense uniform grid over `bounds` (counting sort: cellStart + order). */
interface Grid {
  min: THREE.Vector3;
  nx: number;
  ny: number;
  nz: number;
  start: Int32Array;
  order: Int32Array;
}

function buildGrid(cloud: Cloud, bounds: THREE.Box3): Grid {
  const size = bounds.getSize(new THREE.Vector3());
  const nx = Math.max(1, Math.ceil(size.x / CELL));
  const ny = Math.max(1, Math.ceil(size.y / CELL));
  const nz = Math.max(1, Math.ceil(size.z / CELL));
  const cells = nx * ny * nz;
  const cellOf = new Int32Array(cloud.n);
  const counts = new Int32Array(cells + 1);
  const { min } = bounds;
  for (let i = 0; i < cloud.n; i++) {
    const ix = Math.min(nx - 1, Math.floor((cloud.pos[i * 3] - min.x) / CELL));
    const iy = Math.min(ny - 1, Math.floor((cloud.pos[i * 3 + 1] - min.y) / CELL));
    const iz = Math.min(nz - 1, Math.floor((cloud.pos[i * 3 + 2] - min.z) / CELL));
    const c = (iz * ny + iy) * nx + ix;
    cellOf[i] = c;
    counts[c + 1]++;
  }
  for (let c = 0; c < cells; c++) counts[c + 1] += counts[c];
  const start = counts.slice();
  const fill = counts.slice(0, cells);
  const order = new Int32Array(cloud.n);
  for (let i = 0; i < cloud.n; i++) order[fill[cellOf[i]]++] = i;
  return { min: min.clone(), nx, ny, nz, start, order };
}

function median(values: Float32Array, n: number): number {
  if (!n) return 0;
  const s = values.slice(0, n).sort();
  return s[n >> 1];
}

/**
 * Bakes the reconstruction's colours onto `meshes` (their current world matrices).
 * Fetches the .splat itself (the browser cache usually has it from the splat viewer).
 */
export async function bakeSplatColors(
  url: string,
  transform: SplatTransform,
  meshes: THREE.Mesh[],
  signal?: AbortSignal,
): Promise<BakeResult> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Error ${res.status} baixant la reconstrucció`);
  const buffer = await res.arrayBuffer();
  throwIfAborted(signal);

  // Only gaussians near the car body matter: grid bounds = body box + search radius.
  const bounds = new THREE.Box3();
  meshes.forEach((mesh) => bounds.expandByObject(mesh));
  if (bounds.isEmpty()) throw new Error('model sense carrosseria');
  bounds.expandByScalar(SEARCH_RADIUS + 0.01);

  const cloud = parseSplat(buffer, transform, bounds);
  const grid = buildGrid(cloud, bounds);
  await yieldToBrowser();
  throwIfAborted(signal);

  const r2 = SEARCH_RADIUS * SEARCH_RADIUS;
  const reach = Math.ceil(SEARCH_RADIUS / CELL);
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  // Pass 1: weighted sums per vertex.
  const sums = new Map<THREE.Mesh, { rgb: Float32Array; w: Float32Array }>();
  let sliceStart = performance.now();
  for (const mesh of meshes) {
    const posAttr = mesh.geometry.getAttribute('position');
    if (!posAttr) continue;
    const normAttr = mesh.geometry.getAttribute('normal');
    const matrix = mesh.matrixWorld.clone();
    normalMatrix.getNormalMatrix(matrix);
    const count = posAttr.count;
    const rgb = new Float32Array(count * 3);
    const w = new Float32Array(count);
    sums.set(mesh, { rgb, w });
    for (let i = 0; i < count; i++) {
      if ((i & 255) === 0 && performance.now() - sliceStart > SLICE_MS) {
        await yieldToBrowser();
        throwIfAborted(signal);
        sliceStart = performance.now();
      }
      // getX/Y/Z de-normalise quantized (KHR_mesh_quantization) attributes.
      v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(matrix);
      const hasN = !!normAttr;
      if (hasN) nrm.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)).applyMatrix3(normalMatrix).normalize();
      const cx = Math.floor((v.x - grid.min.x) / CELL);
      const cy = Math.floor((v.y - grid.min.y) / CELL);
      const cz = Math.floor((v.z - grid.min.z) / CELL);
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let iz = Math.max(0, cz - reach); iz <= Math.min(grid.nz - 1, cz + reach); iz++) {
        for (let iy = Math.max(0, cy - reach); iy <= Math.min(grid.ny - 1, cy + reach); iy++) {
          const row = (iz * grid.ny + iy) * grid.nx;
          for (let ix = Math.max(0, cx - reach); ix <= Math.min(grid.nx - 1, cx + reach); ix++) {
            const c = row + ix;
            for (let k = grid.start[c], end = grid.start[c + 1]; k < end; k++) {
              const g = grid.order[k];
              const dx = cloud.pos[g * 3] - v.x;
              const dy = cloud.pos[g * 3 + 1] - v.y;
              const dz = cloud.pos[g * 3 + 2] - v.z;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 >= r2) continue;
              if (hasN && dx * nrm.x + dy * nrm.y + dz * nrm.z < -MAX_BEHIND) continue;
              const fall = 1 - d2 / r2;
              const wt = cloud.alpha[g] * fall * fall;
              sr += cloud.col[g * 3] * wt;
              sg += cloud.col[g * 3 + 1] * wt;
              sb += cloud.col[g * 3 + 2] * wt;
              sw += wt;
            }
          }
        }
      }
      rgb[i * 3] = sr; rgb[i * 3 + 1] = sg; rgb[i * 3 + 2] = sb;
      w[i] = sw;
    }
  }

  // Dominant body colour: per-channel median of the covered vertices' mean colours.
  let total = 0;
  let covered = 0;
  for (const { w } of sums.values()) {
    total += w.length;
    for (let i = 0; i < w.length; i++) if (w[i] >= COVERED_WEIGHT) covered++;
  }
  const step = Math.max(1, Math.floor(covered / 20000));
  const cap = Math.ceil(covered / step) + 1;
  const rs = new Float32Array(cap), gs = new Float32Array(cap), bs = new Float32Array(cap);
  let m = 0, seen = 0;
  for (const { rgb, w } of sums.values()) {
    for (let i = 0; i < w.length; i++) {
      if (w[i] < COVERED_WEIGHT) continue;
      if (seen++ % step || m >= cap) continue;
      rs[m] = rgb[i * 3] / w[i]; gs[m] = rgb[i * 3 + 1] / w[i]; bs[m] = rgb[i * 3 + 2] / w[i];
      m++;
    }
  }
  if (!m) throw new Error('la reconstrucció no cobreix la carrosseria');
  const dominant = new THREE.Color().setRGB(median(rs, m), median(gs, m), median(bs, m), THREE.LinearSRGBColorSpace);

  // Pass 2: final colour = weighted mean with a weak prior on the dominant colour
  // (vertices without neighbours get the dominant colour itself).
  const colors = new Map<THREE.Mesh, Float32Array>();
  for (const [mesh, { rgb, w }] of sums) {
    const out = new Float32Array(rgb.length);
    for (let i = 0; i < w.length; i++) {
      const den = w[i] + PRIOR_WEIGHT;
      out[i * 3] = (rgb[i * 3] + PRIOR_WEIGHT * dominant.r) / den;
      out[i * 3 + 1] = (rgb[i * 3 + 1] + PRIOR_WEIGHT * dominant.g) / den;
      out[i * 3 + 2] = (rgb[i * 3 + 2] + PRIOR_WEIGHT * dominant.b) / den;
    }
    normalizeTowards(out, dominant);
    smoothOnMesh(out, mesh.geometry);
    colors.set(mesh, out);
  }
  return { colors, dominant, coverage: total ? covered / total : 0 };
}

/**
 * "A car, not a smear": a body panel is essentially one paint colour, so deviations from the
 * dominant colour (reflections, background bleeding through, under-trained blobs) are
 * compressed smoothly — small real variations survive, big outliers fade into the paint.
 */
const NORMALIZE_TAU = 0.07; // linear-RGB distance at which a deviation is halved

/** `mask` (per vertex, optional): only vertices with mask[i] = 1 are touched. */
export function normalizeTowards(out: Float32Array, dom: THREE.Color, tau = NORMALIZE_TAU, mask?: Uint8Array | null) {
  for (let i = 0; i < out.length; i += 3) {
    if (mask && !mask[i / 3]) continue;
    const dr = out[i] - dom.r, dg = out[i + 1] - dom.g, db = out[i + 2] - dom.b;
    const d = Math.sqrt(dr * dr + dg * dg + db * db);
    const k = 1 / (1 + (d / tau) ** 2);
    out[i] = dom.r + dr * k; out[i + 1] = dom.g + dg * k; out[i + 2] = dom.b + db * k;
  }
}

/**
 * Laplacian smoothing of vertex colours along the mesh's own triangles (no speckles).
 * With `mask`, only masked vertices move and only masked neighbours are averaged (paint never
 * bleeds into glass / tyres and vice versa).
 */
const SMOOTH_ITERS = 8;
const SMOOTH_LAMBDA = 0.6;

export function smoothOnMesh(out: Float32Array, geometry: THREE.BufferGeometry, mask?: Uint8Array | null, iters = SMOOTH_ITERS) {
  const index = geometry.getIndex();
  const n = out.length / 3;
  if (!index || n < 3) return;
  // CSR adjacency from the triangle list.
  const deg = new Uint32Array(n);
  const idx = index.array;
  for (let t = 0; t + 2 < idx.length; t += 3) { deg[idx[t]] += 2; deg[idx[t + 1]] += 2; deg[idx[t + 2]] += 2; }
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + deg[i];
  const nbr = new Uint32Array(start[n]);
  const fill = start.slice(0, n);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    nbr[fill[a]++] = b; nbr[fill[a]++] = c;
    nbr[fill[b]++] = a; nbr[fill[b]++] = c;
    nbr[fill[c]++] = a; nbr[fill[c]++] = b;
  }
  let src = out, dst = new Float32Array(out.length);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      const s0 = start[i], s1 = start[i + 1];
      let r = 0, g = 0, b = 0, cnt = 0;
      if (!mask || mask[i]) {
        for (let k = s0; k < s1; k++) {
          if (mask && !mask[nbr[k]]) continue;
          const j = nbr[k] * 3; r += src[j]; g += src[j + 1]; b += src[j + 2]; cnt++;
        }
      }
      if (!cnt) { dst[i * 3] = src[i * 3]; dst[i * 3 + 1] = src[i * 3 + 1]; dst[i * 3 + 2] = src[i * 3 + 2]; continue; }
      const inv = 1 / cnt;
      dst[i * 3] = src[i * 3] + SMOOTH_LAMBDA * (r * inv - src[i * 3]);
      dst[i * 3 + 1] = src[i * 3 + 1] + SMOOTH_LAMBDA * (g * inv - src[i * 3 + 1]);
      dst[i * 3 + 2] = src[i * 3 + 2] + SMOOTH_LAMBDA * (b * inv - src[i * 3 + 2]);
    }
    [src, dst] = [dst, src];
  }
  if (src !== out) out.set(src);
}
