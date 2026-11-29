#!/usr/bin/env node
/**
 * Prepara el modelo 3D del vehículo para TIMAMFAYA.
 *
 *   node scripts/prepare-vehicle-glb.mjs <entrada.glb> [salida.glb]
 *
 * Modelo de partida: «Sedan» de Grab3D (CC0 1.0, dominio público),
 * https://grab3d.com/models/vehicles/sedan/ — descarga directa: https://grab3d.com/dl/sedan/sedan.glb
 *
 * Qué hace:
 *  1. Repinta la textura de carrocería en gris plata (el original es azul cielo y crema)
 *     y pasa los tapacubos y molduras a tonos neutros.
 *  2. Divide la carrocería (una sola malla) en piezas: cada triángulo se asigna por su
 *     posición y orientación en el coche, y faros/pilotos por el color de la textura.
 *     Cada pieza queda en un nodo `part__<VehiclePart>`.
 *  3. Separa el parabrisas del resto de cristales.
 *  4. Optimiza: elimina datos sin uso, cuantiza y comprime con meshopt.
 *
 * Ejes del modelo: +Z frontal, +X lado izquierdo, +Y arriba (los del original).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import jpeg from 'jpeg-js';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [input, output = 'public/models/vehicle.glb'] = process.argv.slice(2);
if (!input) {
  console.error('Uso: node scripts/prepare-vehicle-glb.mjs <entrada.glb> [salida.glb]');
  process.exit(1);
}

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});
const doc = await io.read(input);
const root = doc.getRoot();
const byName = (name) => root.listNodes().find((n) => n.getName() === name);
const material = (name) => root.listMaterials().find((m) => m.getName() === name);

/* ---------- 1. Colores ---------- */

const SILVER = [150, 155, 163]; // gris plata de la carrocería
const BUMPER = [138, 142, 150]; // paragolpes y techo, un punto más oscuros
const LAMP = [238, 238, 230]; // faros

const rgbToHsl = (r, g, b) => {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};

/** Clase de color de un texel de la carrocería. */
function texelKind(r, g, b) {
  const [h, s, l] = rgbToHsl(r, g, b);
  if (l < 0.3) return 'dark';
  if (h >= 190 && h <= 225 && s > 0.3) return 'paint'; // azul cielo
  if (h >= 35 && h <= 60 && s > 0.45 && l < 0.8) return 'lamp'; // amarillo de faros (el crema es más claro)
  if ((h <= 15 || h >= 345) && s > 0.4) return 'tail'; // rojo de pilotos
  return 'cream'; // crema y tonos claros intermedios (bordes antialiasados)
}

const body = material('sedan_body_pbr');
const baseTex = body.getBaseColorTexture();
const decoded = jpeg.decode(baseTex.getImage(), { useTArray: true });
const { width: W, height: H, data: pixels } = decoded;
const kinds = new Array(W * H);
for (let i = 0; i < W * H; i++) {
  const o = i * 4;
  const [r, g, b] = [pixels[o], pixels[o + 1], pixels[o + 2]];
  const kind = (kinds[i] = texelKind(r, g, b));
  // Se conserva la luminosidad relativa (sombreados pintados) al cambiar el tono.
  const shade = (target, ref) => {
    const k = (0.299 * r + 0.587 * g + 0.114 * b) / ref;
    pixels[o] = Math.min(255, target[0] * k);
    pixels[o + 1] = Math.min(255, target[1] * k);
    pixels[o + 2] = Math.min(255, target[2] * k);
  };
  if (kind === 'paint') shade(SILVER, 172);
  else if (kind === 'cream') shade(BUMPER, 236);
  else if (kind === 'lamp') shade(LAMP, 190);
}
baseTex.setImage(new Uint8Array(jpeg.encode({ width: W, height: H, data: pixels }, 90).data)).setMimeType('image/jpeg');
// Acabado de pintura uniforme (la textura de rugosidad original deja manchas en el techo).
body.setMetallicRoughnessTexture(null).setMetallicFactor(0.35).setRoughnessFactor(0.38);
body.setNormalTexture(null);

for (const m of root.listMaterials()) {
  if (m.getName().startsWith('sedan_hubcap_sky')) m.setBaseColorFactor([0.62, 0.64, 0.67, 1]).setMetallicFactor(0.6).setRoughnessFactor(0.35);
  if (m.getName().startsWith('sedan_trim_white')) m.setBaseColorFactor([0.7, 0.71, 0.73, 1]);
}
material('sedan_window_glass_x')?.setBaseColorFactor([0.05, 0.06, 0.075, 1]).setMetallicFactor(0.2);

/** Clase de color dominante en la textura bajo un triángulo (centro de sus UV). */
function kindAtUV(u, v) {
  const x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
  const y = Math.min(H - 1, Math.max(0, Math.floor((v - Math.floor(v)) * H)));
  return kinds[y * W + x];
}

/* ---------- 2–3. División en piezas ---------- */

const side = (x) => (x >= 0 ? 'izquierda' : 'derecha');
const sideM = (x) => (x >= 0 ? 'izquierdo' : 'derecho');

/** Carrocería: c = centro, n = normal (coordenadas del coche), kind = color de la textura. */
function bodyPart(c, n, kind) {
  const [x, y, z] = c;
  const ax = Math.abs(x);
  if (kind === 'lamp' && z > 1.5) return `faro_${sideM(x)}`;
  if (kind === 'tail' && z < -1.5) return `piloto_${sideM(x)}`;
  if (n[1] < -0.6) return 'body'; // bajos

  // Retrovisores: salientes laterales a la altura de la base del parabrisas.
  if (ax > 0.86 && y > 0.9 && y < 1.2 && z > 0.35 && z < 1.0) return `retrovisor_${sideM(x)}`;

  // Paragolpes: franja inferior delantera y trasera.
  if (z > 1.95 && y < 0.72) return 'parachoques_delantero';
  if (z < -1.95 && y < 0.72) return 'parachoques_trasero';

  // Habitáculo: techo y montantes.
  if (y > 1.3) return 'techo';
  if (y > 0.98 && z > -1.45 && z < 0.95) return 'body'; // montantes

  // Superficies superiores: capó y tapa del maletero.
  if (n[1] > 0.55 || (Math.abs(n[2]) > 0.6 && y > 0.72)) {
    if (z > 0.8) return ax > 0.78 ? `aleta_delantera_${side(x)}` : 'capo';
    if (z < -1.3) return ax > 0.78 ? `aleta_trasera_${side(x)}` : 'maletero';
  }

  // Laterales.
  if (z > 0.8) return `aleta_delantera_${side(x)}`;
  if (z > -0.25) return `puerta_delantera_${side(x)}`;
  if (z > -1.3) return `puerta_trasera_${side(x)}`;
  return `aleta_trasera_${side(x)}`;
}

const SPLITS = {
  sedan_body: { rule: bodyPart, uv: true },
  sedan_windows: { rule: (c, n) => (c[2] > 0.3 && n[2] > 0.25 ? 'parabrisas' : 'glass') },
};

const mul = (m, v, w) => [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + (w ? m[12 + r] : 0));
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

const counts = {};
for (const [name, { rule, uv }] of Object.entries(SPLITS)) {
  const node = byName(name);
  const mesh = node?.getMesh();
  if (!mesh) throw new Error(`No existe el nodo ${name} en el modelo`);
  const world = node.getWorldMatrix();
  const byPart = new Map();

  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const tex = prim.getAttribute('TEXCOORD_0');
    const idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    const at = (i) => (idx ? idx.getScalar(i) : i);
    const lists = new Map();
    for (let t = 0; t < count; t += 3) {
      const tri = [at(t), at(t + 1), at(t + 2)];
      const [a, b, c] = tri.map((i) => mul(world, pos.getElement(i, []), true));
      const center = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const e1 = [0, 1, 2].map((k) => b[k] - a[k]);
      const e2 = [0, 1, 2].map((k) => c[k] - a[k]);
      const normal = norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
      let kind;
      if (uv && tex) {
        const uvs = tri.map((i) => tex.getElement(i, []));
        kind = kindAtUV((uvs[0][0] + uvs[1][0] + uvs[2][0]) / 3, (uvs[0][1] + uvs[1][1] + uvs[2][1]) / 3);
      }
      const part = rule(center, normal, kind);
      if (!lists.has(part)) lists.set(part, []);
      lists.get(part).push(...tri);
    }
    for (const [part, list] of lists) {
      const p = prim.clone();
      p.setIndices(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(pos.getCount() > 65535 ? new Uint32Array(list) : new Uint16Array(list))
          .setBuffer(root.listBuffers()[0]),
      );
      if (!byPart.has(part)) byPart.set(part, doc.createMesh(`${name}__${part}`));
      byPart.get(part).addPrimitive(p);
      counts[part] = (counts[part] ?? 0) + list.length / 3;
    }
  }

  node.setMesh(null);
  for (const [part, partMesh] of byPart) {
    const decorative = part === 'body' || part === 'glass';
    node.addChild(doc.createNode(decorative ? `${name}__${part}` : `part__${part}`).setMesh(partMesh));
  }
}
console.log('Triángulos por pieza:', counts);

/* ---------- 4. Optimización ---------- */

doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await doc.transform(prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

await io.write(output, doc);
console.log(`Escrito ${output}`);
