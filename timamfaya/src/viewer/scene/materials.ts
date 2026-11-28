import * as THREE from 'three';

/** sRGB → linear (three r181 no longer exports SRGBToLinear). */
const srgbToLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));

/**
 * Per-mesh material helpers. Every mesh of the viewer's car gets its OWN clone of the
 * GLB material (see useCar), so tinting one panel never touches the shared GLTF cache.
 */

export interface CarMaterialData {
  baseColor: THREE.Color;
  baseMap: THREE.Texture | null;
  /** Shader uniform: 0 = normal, 1 = "not reviewed" hatch. */
  hatch: { value: number };
  isPaint: boolean;
}

export const carMaterialData = (m: THREE.Material) => m.userData as CarMaterialData;

/**
 * Clones `source` for one mesh and patches its shader with a world-space diagonal hatch
 * (desaturated grey stripes) driven by the `uHatch` uniform. No recompilation when the
 * uniform changes; all clones share the same program.
 */
export function cloneCarMaterial(source: THREE.Material, isPaint: boolean): THREE.Material {
  const material = source.clone();
  const std = material as THREE.MeshStandardMaterial;
  const data: CarMaterialData = {
    baseColor: std.color ? std.color.clone() : new THREE.Color(1, 1, 1),
    baseMap: std.map ?? null,
    hatch: { value: 0 },
    isPaint,
  };
  Object.assign(material.userData, data);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHatch = carMaterialData(material).hatch;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHatchPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHatchPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHatch;\nvarying vec3 vHatchPos;')
      .replace('#include <opaque_fragment>', HATCH_FRAGMENT);
  };
  // Same key for every clone: one shader program for the whole car.
  material.customProgramCacheKey = () => 'rodi-hatch';
  return material;
}

const HATCH_FRAGMENT = /* glsl */ `
#include <opaque_fragment>
if (uHatch > 0.0) {
  vec3 c = gl_FragColor.rgb;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 grey = vec3(lum * 0.55 + 0.32);
  float stripe = step(0.5, fract((vHatchPos.x + vHatchPos.y + vHatchPos.z) * 7.0));
  vec3 hatched = mix(grey, grey * 0.72, stripe);
  gl_FragColor.rgb = mix(c, hatched, uHatch * 0.85);
}
`;

/* ---------- Paint ---------- */

const mapMeanCache = new WeakMap<THREE.Texture, THREE.Color>();

/**
 * Mean linear colour of a texture (8×8 downsample on a canvas). The body paint is
 * `colour × map`, so dividing the wanted colour by the map mean keeps the texture detail
 * while the panel averages to the requested paint. Falls back to white if unreadable.
 */
function mapMean(map: THREE.Texture): THREE.Color {
  const cached = mapMeanCache.get(map);
  if (cached) return cached;
  const mean = new THREE.Color(1, 1, 1);
  try {
    const img = map.image as CanvasImageSource | undefined;
    if (img) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, 8, 8);
        const px = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < px.length; i += 4) {
          r += srgbToLinear(px[i] / 255);
          g += srgbToLinear(px[i + 1] / 255);
          b += srgbToLinear(px[i + 2] / 255);
        }
        const n = px.length / 4;
        mean.setRGB(Math.max(r / n, 0.05), Math.max(g / n, 0.05), Math.max(b / n, 0.05));
      }
    }
  } catch {
    // Tainted / unreadable image: keep plain multiplication.
  }
  mapMeanCache.set(map, mean);
  return mean;
}

/** Applies `hex` (or the GLB default when undefined/invalid) to a paint material clone. */
export function applyPaint(material: THREE.Material, hex: string | undefined) {
  const std = material as THREE.MeshStandardMaterial;
  const data = carMaterialData(material);
  if (!data.isPaint || !std.color) return;
  const valid = typeof hex === 'string' && /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex.trim());
  if (!valid) {
    std.color.copy(data.baseColor);
    return;
  }
  const wanted = new THREE.Color(hex!.trim().startsWith('#') ? hex!.trim() : `#${hex!.trim()}`);
  if (data.baseMap) {
    const mean = mapMean(data.baseMap);
    wanted.setRGB(wanted.r / mean.r, wanted.g / mean.g, wanted.b / mean.b);
  }
  std.color.copy(wanted);
}
