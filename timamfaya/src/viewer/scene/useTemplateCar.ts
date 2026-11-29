import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { VEHICLE_MODEL } from '../modelConfig';
import { carMaterialData, cloneCarMaterial, mapMean } from './materials';
import { CAR_LENGTH } from './useCar';

/**
 * A clean car template from the library, shown instead of the part-segmented sedan.
 * Colours live in a per-vertex `color` attribute on the template's own geometry clone:
 * `base` = the template's look (COLOR_0 × material colour), repainted per vertex by the
 * frame/splat colour bake or a manual paint colour (paint vertices only).
 */
export interface TemplateCar {
  url: string;
  root: THREE.Group;
  meshes: THREE.Mesh[];
  /** Linear RGB per vertex (itemSize 3), aligned with `meshes`. */
  base: Float32Array[];
  /** 1 = body paint (repaintable), 0 = glass / tyre / lamp / trim — aligned with `meshes`. */
  paint: Uint8Array[];
  /** Box of the normalised GLB before any scale (metres, x = width, y = height, z = length). */
  size: { width: number; height: number; length: number };
}

/** Materials that are never body paint, whatever their colour. */
const NON_PAINT_NAME = /(glass|window|vidre|cristal|windshield|tyre|tire|rubber|neum|wheel|rim|llanta|light|lamp|led|chrome|grill|interior|seat|plate)/i;
/** Linear luminance under which a base colour reads as glass / tyre / black trim. */
const DARK_LUM = 0.035;
/** Vertex alpha under which COLOR_0 marks glass (the prep script keeps material alpha). */
const GLASS_ALPHA = 0.9;
/** sRGB distance to the template's own body colour within which a vertex is body paint. */
const PAINT_TOL = 0.2;
/**
 * The offline prep script (trimesh) writes texture/material colours into COLOR_0 as raw 0–255
 * sRGB values, while glTF says COLOR_0 is linear: decode them as sRGB.
 */
const COLOR_0_IS_SRGB = true;

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const srgbToLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const linearToSrgb = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

/**
 * Body paint of a template: the prep script merges everything into one vertex-coloured mesh
 * (no material names left), so paint = vertices close to the template's dominant colour
 * (most common 4-bit sRGB bin, i.e. the largest area after densification), minus dark
 * glass / tyres and translucent vertices.
 */
function classifyPaint(base: Float32Array[], candIn: Uint8Array[]): Uint8Array[] {
  // Sketchfab-derived templates can come out with every vertex excluded by material name /
  // transparency / alpha (all exported as one translucent-flagged mesh). If almost nothing is
  // left, fall back to colour only: anything not dark is a paint candidate.
  let total = 0, kept = 0;
  candIn.forEach((m) => { total += m.length; for (let i = 0; i < m.length; i++) kept += m[i]; });
  const cand = kept < 0.1 * total
    ? base.map((rgb) => {
        const m = new Uint8Array(rgb.length / 3);
        for (let i = 0; i < m.length; i++) m[i] = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) > DARK_LUM ? 1 : 0;
        return m;
      })
    : candIn;
  const bins = new Float64Array(4096 * 4); // count, r, g, b (sRGB)
  base.forEach((rgb, mi) => {
    for (let i = 0; i < cand[mi].length; i++) {
      if (!cand[mi][i]) continue;
      const r = linearToSrgb(rgb[i * 3]), g = linearToSrgb(rgb[i * 3 + 1]), b = linearToSrgb(rgb[i * 3 + 2]);
      const q = ((Math.min(15, (r * 16) | 0) << 8) | (Math.min(15, (g * 16) | 0) << 4) | Math.min(15, (b * 16) | 0)) * 4;
      bins[q]++; bins[q + 1] += r; bins[q + 2] += g; bins[q + 3] += b;
    }
  });
  let best = -1;
  for (let q = 0; q < bins.length; q += 4) if (bins[q] > 0 && (best < 0 || bins[q] > bins[best])) best = q;
  if (best < 0) return cand;
  const dom = [bins[best + 1] / bins[best], bins[best + 2] / bins[best], bins[best + 3] / bins[best]];
  const tol2 = PAINT_TOL * PAINT_TOL;
  return base.map((rgb, mi) => {
    const out = new Uint8Array(cand[mi].length);
    for (let i = 0; i < out.length; i++) {
      if (!cand[mi][i]) continue;
      const dr = linearToSrgb(rgb[i * 3]) - dom[0], dg = linearToSrgb(rgb[i * 3 + 1]) - dom[1], db = linearToSrgb(rgb[i * 3 + 2]) - dom[2];
      out[i] = dr * dr + dg * dg + db * db <= tol2 ? 1 : 0;
    }
    return out;
  });
}

/** Builds the BVH once so taps, pin projection and visibility rays are fast from frame one. */
export function ensureBvh(mesh: THREE.Mesh) {
  const geo = mesh.geometry as THREE.BufferGeometry & { boundsTree?: MeshBVH };
  if (!geo.boundsTree) geo.boundsTree = new MeshBVH(geo);
  mesh.raycast = acceleratedRaycast;
}

/**
 * Loads + normalises a template GLB (same rule as useCar: 4.5 m long, centred, on the ground).
 * `url` null → no template (the sedan is the visible car); the sedan GLB is then requested
 * from the (already warm) cache so the hook order never changes.
 */
export function useTemplateCar(url: string | null): TemplateCar | null {
  const gltf = useGLTF(url ?? VEHICLE_MODEL.url);
  return useMemo(() => {
    if (!url) return null;
    const root = new THREE.Group();
    root.name = 'rodi-template';
    const model = gltf.scene.clone(true);
    root.add(model);

    const raw = new THREE.Box3().setFromObject(model);
    const rawSize = raw.getSize(new THREE.Vector3());
    model.scale.setScalar(CAR_LENGTH / Math.max(rawSize.x, rawSize.z, 1e-6));
    const scaled = new THREE.Box3().setFromObject(model);
    const center = scaled.getCenter(new THREE.Vector3());
    const dims = scaled.getSize(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, scaled.min.y, center.z));
    root.updateMatrixWorld(true);

    const meshes: THREE.Mesh[] = [];
    const base: Float32Array[] = [];
    const paint: Uint8Array[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      const geo = mesh.geometry.clone();
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      const pos = geo.getAttribute('position');
      const n = pos.count;
      const vc = geo.getAttribute('color');
      const mc = srcMat.color ? srcMat.color.clone() : new THREE.Color(1, 1, 1);
      const mean = srcMat.map ? mapMean(srcMat.map) : null;
      const k = mean ? [mc.r * mean.r, mc.g * mean.g, mc.b * mean.b] : [mc.r, mc.g, mc.b];
      const nonPaintMat = NON_PAINT_NAME.test(`${srcMat.name ?? ''} ${mesh.name}`) || (srcMat.transparent && srcMat.opacity < 0.98);
      const rgb = new Float32Array(n * 3);
      const mask = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        // getX/Y/Z de-normalise quantized / normalized (Uint8/Uint16) colours.
        const dec = (c: number) => (COLOR_0_IS_SRGB ? srgbToLinear(c) : c);
        const r = k[0] * (vc ? dec(vc.getX(i)) : 1);
        const g = k[1] * (vc ? dec(vc.getY(i)) : 1);
        const b = k[2] * (vc ? dec(vc.getZ(i)) : 1);
        rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b;
        const glass = !!vc && vc.itemSize === 4 && vc.getW(i) < GLASS_ALPHA;
        mask[i] = !nonPaintMat && !glass && lum(r, g, b) > DARK_LUM ? 1 : 0;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(rgb.slice(), 3));
      mesh.geometry = geo;
      const mat = cloneCarMaterial(srcMat, false) as THREE.MeshStandardMaterial;
      mat.vertexColors = true;
      // The vertex colour carries the whole colour; a map keeps its detail but averages to 1.
      if (mat.color) {
        if (mean) mat.color.setRGB(1 / mean.r, 1 / mean.g, 1 / mean.b);
        else mat.color.setRGB(1, 1, 1);
      }
      carMaterialData(mat).baked = true;
      mesh.material = mat;
      ensureBvh(mesh);
      meshes.push(mesh);
      base.push(rgb);
      paint.push(mask);
    });

    return { url, root, meshes, base, paint: classifyPaint(base, paint), size: { width: dims.x, height: dims.y, length: dims.z } };
  }, [gltf, url]);
}
