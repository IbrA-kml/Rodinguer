import { useEffect, useState } from 'react';
import * as THREE from 'three';

/**
 * "Combinat": the reconstruction is the car; the 3D object only shows where the reconstruction
 * has NO data (holes: roof, badly filmed parts), faint. Per-vertex `holeAlpha` = 1 − coverage by
 * nearby gaussians, smoothed along the mesh, multiplies a translucent copy of each visible mesh
 * (the original stays as an invisible depth occluder for pins and the far side).
 */
const RADIUS = 0.045;          // gaussians closer than this to a vertex "cover" it (m)
const CELL = RADIUS;
const COVER_FULL = 0.9;        // summed weight at which the vertex is fully covered
const HOLE_OPACITY = 0.6;      // object opacity inside the holes when the slider reaches 50 %
const SMOOTH_ITERS = 4;
const OVERLAY_ORDER = 6;       // after the cleaned splat and the occluder

function holeAlpha(mesh: THREE.Mesh, centers: Float32Array, alphas: Float32Array, grid: Map<number, number[]>): Float32Array {
  const pos = mesh.geometry.getAttribute('position');
  const n = pos.count;
  const out = new Float32Array(n);
  const v = new THREE.Vector3();
  const m = mesh.matrixWorld;
  const r2 = RADIUS * RADIUS;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    const cx = Math.floor(v.x / CELL), cy = Math.floor(v.y / CELL), cz = Math.floor(v.z / CELL);
    let w = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(((cx + dx) * 73856093) ^ ((cy + dy) * 19349663) ^ ((cz + dz) * 83492791));
      if (!list) continue;
      for (const g of list) {
        const ex = centers[g * 3] - v.x, ey = centers[g * 3 + 1] - v.y, ez = centers[g * 3 + 2] - v.z;
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 < r2) w += alphas[g] * (1 - d2 / r2);
      }
    }
    out[i] = 1 - Math.min(1, w / COVER_FULL);
  }
  // Smooth along the triangles so the object fades in/out of the holes instead of speckling.
  const index = mesh.geometry.getIndex();
  if (index) {
    const idx = index.array;
    for (let it = 0; it < SMOOTH_ITERS; it++) {
      const sum = new Float32Array(n), cnt = new Float32Array(n);
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2];
        const s = out[a] + out[b] + out[c];
        sum[a] += s; sum[b] += s; sum[c] += s; cnt[a] += 3; cnt[b] += 3; cnt[c] += 3;
      }
      for (let i = 0; i < n; i++) if (cnt[i]) out[i] = 0.5 * out[i] + 0.5 * (sum[i] / cnt[i]);
    }
  }
  return out;
}

function overlayMaterial(src: THREE.Material, mix: { value: number }, hole: { value: number }): THREE.Material {
  const mat = src.clone() as THREE.MeshStandardMaterial;
  mat.transparent = true;
  mat.opacity = src.opacity ?? 1;
  mat.depthWrite = false;
  mat.colorWrite = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMix = mix;
    shader.uniforms.uHole = hole;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float holeAlpha;\nvarying float vHoleAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHoleAlpha = holeAlpha;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHoleAlpha;\nuniform float uMix;\nuniform float uHole;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.a *= max(vHoleAlpha * ${HOLE_OPACITY.toFixed(3)} * uHole, uMix);`);
  };
  mat.customProgramCacheKey = () => 'timamfaya-hole-overlay';
  return mat;
}

export function HoleOverlay({ meshes, centers, alphas, visible, mix = 0 }: { meshes: THREE.Mesh[]; centers: Float32Array; alphas: Float32Array; visible: boolean; mix?: number }) {
  const [ready, setReady] = useState<THREE.Mesh[] | null>(null);
  const [mixU] = useState(() => ({ value: 0 }));
  const [holeU] = useState(() => ({ value: 0 }));
  // Slider: 0–50 % the object fills the holes, 50–100 % it covers the whole car.
  // Shared uniforms: no recompiles while sliding.
  const m01 = Math.min(1, Math.max(0, mix));
  holeU.value = Math.min(1, m01 * 2);
  mixU.value = Math.max(0, (m01 - 0.5) * 2);

  useEffect(() => {
    let cancelled = false;
    const grid = new Map<number, number[]>();
    for (let g = 0; g < alphas.length; g++) {
      const k = (Math.floor(centers[g * 3] / CELL) * 73856093) ^ (Math.floor(centers[g * 3 + 1] / CELL) * 19349663) ^ (Math.floor(centers[g * 3 + 2] / CELL) * 83492791);
      const l = grid.get(k);
      if (l) l.push(g); else grid.set(k, [g]);
    }
    const made: THREE.Mesh[] = [];
    (async () => {
      for (const mesh of meshes) {
        if (cancelled) return;
        mesh.updateWorldMatrix(true, false);
        const alpha = holeAlpha(mesh, centers, alphas, grid);
        // Own geometry view: same buffers, plus the hole attribute (shared geometry untouched).
        const geo = new THREE.BufferGeometry();
        for (const [name, attr] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(name, attr);
        geo.setIndex(mesh.geometry.getIndex());
        geo.setAttribute('holeAlpha', new THREE.BufferAttribute(alpha, 1));
        const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const o = new THREE.Mesh(geo, overlayMaterial(src, mixU, holeU));
        o.renderOrder = OVERLAY_ORDER;
        o.raycast = () => {}; // taps and pin placement keep using the real meshes
        o.layers.mask = mesh.layers.mask;
        mesh.add(o);
        made.push(o);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!cancelled) setReady(made);
    })();
    return () => {
      cancelled = true;
      for (const o of made) {
        o.removeFromParent();
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      setReady(null);
    };
  }, [meshes, centers, alphas]);

  useEffect(() => {
    if (ready) for (const o of ready) o.visible = visible;
  }, [ready, visible]);
  return null;
}
