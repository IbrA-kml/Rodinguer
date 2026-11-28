import * as THREE from 'three';
import type { VehiclePart } from '@/data/types';

/**
 * Coche provisional: berlina aerodinámica genérica, gris y sin detalles
 * (acabado tipo maqueta de arcilla), generada por código.
 *
 * Convención de ejes (la misma que debe seguir el GLB definitivo):
 *   +Z = frontal del vehículo · +X = lado izquierdo (del conductor) · +Y = arriba.
 * Unidades en metros aproximados (largo ≈ 4,6 m), apoyado en y = 0.
 *
 * La carrocería es una única superficie suave (secciones transversales a lo
 * largo del coche) que se reparte en mallas por pieza según la zona de cada
 * cara, de modo que cada `VehiclePart` se puede seleccionar y resaltar sin
 * que se noten cortes en el sombreado.
 */
export interface VehicleModel {
  root: THREE.Group;
  parts: Map<VehiclePart, THREE.Mesh[]>;
}

const COLOR = {
  body: '#a4a9b0',
  glass: '#4d535b',
  well: '#2e3238',
  tire: '#34383e',
  rim: '#7d838b',
  seam: '#6b727d',
  headlight: '#dfe3e8',
  taillight: '#7a3a3e',
  handle: '#7d838b',
};

const material = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.08, ...extra });

/* ---------- Silueta ---------- */

const HALF_LENGTH = 2.3;
const MAX_HALF_WIDTH = 0.91;
const WHEEL_Z = 1.42;
const WHEEL_R = 0.34;
const ARCH_R = 0.43;
const ARCH_Y = 0.3;
const WINDSHIELD_BASE_Z = 0.95;

/** Línea de cintura / capó / maletero (altura de la carrocería sin habitáculo). */
const SHOULDER: Array<[number, number]> = [
  [-2.3, 0.86],
  [-2.1, 0.96],
  [-1.7, 1.0],
  [-1.0, 0.99],
  [0, 0.96],
  [0.95, 0.92],
  [1.4, 0.86],
  [1.9, 0.79],
  [2.15, 0.7],
  [2.3, 0.6],
];

/** Altura del habitáculo sobre la cintura (perfil fastback). */
const CABIN: Array<[number, number]> = [
  [-2.3, 0],
  [-1.9, 0],
  [-1.45, 0.16],
  [-0.9, 0.36],
  [-0.35, 0.44],
  [0.15, 0.42],
  [0.55, 0.25],
  [0.95, 0],
  [2.3, 0],
];

/** Interpolación cúbica de Hermite sobre puntos clave [z, valor]. */
function spline(keys: Array<[number, number]>, z: number): number {
  if (z <= keys[0]![0]) return keys[0]![1];
  const last = keys[keys.length - 1]!;
  if (z >= last[0]) return last[1];
  let i = 0;
  while (z > keys[i + 1]![0]) i++;
  const slope = (k: number) => {
    const a = keys[Math.max(0, k - 1)]!;
    const b = keys[Math.min(keys.length - 1, k + 1)]!;
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const [z0, y0] = keys[i]!;
  const [z1, y1] = keys[i + 1]!;
  const h = z1 - z0;
  const t = (z - z0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * slope(i + 1)
  );
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Semiancho en planta: superelipse, más redondeada delante. */
const halfWidth = (z: number) => {
  const p = z > 0 ? 4 : 5;
  const u = Math.min(1, Math.abs(z) / HALF_LENGTH);
  return MAX_HALF_WIDTH * Math.pow(Math.max(0, 1 - Math.pow(u, p)), 1 / p);
};
const shoulder = (z: number) => spline(SHOULDER, z);
const cabin = (z: number) => Math.max(0, spline(CABIN, z));
const bottom = (z: number) => {
  let b = 0.27 + 0.12 * smoothstep(1.9, HALF_LENGTH, Math.abs(z));
  for (const wz of [WHEEL_Z, -WHEEL_Z]) {
    const d = z - wz;
    if (Math.abs(d) < ARCH_R) b = Math.max(b, ARCH_Y + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return b;
};

/** Medio perfil transversal (x ≥ 0), desde el centro inferior hasta el centro del techo. */
function halfSection(z: number): THREE.CatmullRomCurve3 {
  const W = halfWidth(z);
  const S = shoulder(z);
  const B = Math.min(bottom(z), S - 0.08);
  const C = cabin(z);
  const h = S - B;
  const pts: Array<[number, number]> = [
    [0, B],
    [W * 0.9, B],
    [W, B + h * 0.3],
    [W, B + h * 0.8],
    [W * 0.95, S],
    [W * 0.84, S + 0.015 + C * 0.05],
    [W * 0.7, S + 0.022 + C * 0.75],
    [W * 0.45, S + 0.026 + C * 0.97],
    [0, S + 0.03 + C],
  ];
  return new THREE.CatmullRomCurve3(
    pts.map(([x, y]) => new THREE.Vector3(x, y, z)),
    false,
    'centripetal',
  );
}

/** Estaciones a lo largo del coche: más densas en los extremos y en los pasos de rueda. */
function stations(): number[] {
  const zs = new Set<number>();
  const M = 150;
  for (let j = 0; j <= M; j++) zs.add(+(-HALF_LENGTH * Math.cos((Math.PI * j) / M)).toFixed(4));
  for (const wz of [WHEEL_Z, -WHEEL_Z]) {
    for (let a = 0; a <= 48; a++) zs.add(+(wz + ARCH_R * Math.cos((Math.PI * a) / 48) * 0.999).toFixed(4));
  }
  return [...zs].sort((a, b) => a - b);
}

/* ---------- Reparto de la superficie en piezas ---------- */

type Label = VehiclePart | 'body' | 'glass' | 'taillight';

/**
 * Asigna cada cara a una pieza según su posición: z (a lo largo del coche) y
 * t (recorrido del perfil transversal: 0 = bajos, 0,5 = línea de cintura,
 * 1 = centro del techo/capó). Así las juntas siguen líneas limpias.
 */
function classify(c: THREE.Vector3, t: number): Label {
  const side = c.x >= 0 ? 'izquierda' : 'derecha';
  const z = c.z;
  const TOP = 0.56; // por encima: capó / techo / maletero; por debajo: laterales

  if (t < 0.1) return 'body'; // bajos

  // Habitáculo.
  if (t > 0.64 && cabin(z) > 0.03) {
    if (z > 0.2) return t > 0.8 ? 'parabrisas' : t > 0.66 ? 'glass' : 'body';
    if (z > -0.75) return t > 0.86 ? 'techo' : t > 0.66 ? 'glass' : 'body';
    return t > 0.66 ? 'glass' : 'body';
  }

  // Frontal: parachoques abajo, faros envolventes en la esquina, capó arriba.
  if (z > 1.95 && t < 0.4) return 'parachoques_delantero';
  if (z > 1.72 && t >= 0.4 && t < TOP) return side === 'izquierda' ? 'faro_izquierdo' : 'faro_derecho';
  if (z > WINDSHIELD_BASE_Z && t >= TOP) return 'capo';

  // Trasera: franja de luz envolvente, parachoques y portón.
  if (z < -1.98 && t >= 0.44 && t < 0.52) return 'taillight';
  if (z < -2.0) return t < 0.4 ? 'parachoques_trasero' : 'maletero';
  if (z < -1.0 && t >= TOP) return 'maletero';

  // Laterales.
  if (z > WINDSHIELD_BASE_Z) return `aleta_delantera_${side}` as VehiclePart;
  if (z > 0.0) return `puerta_delantera_${side}` as VehiclePart;
  if (z > -1.0) return `puerta_trasera_${side}` as VehiclePart;
  return `aleta_trasera_${side}` as VehiclePart;
}

/* ---------- Construcción ---------- */

export function buildCarModel(): VehicleModel {
  const root = new THREE.Group();
  root.name = 'RodiAeroCar';
  const parts = new Map<VehiclePart, THREE.Mesh[]>();

  const zs = stations();
  const NH = 40; // segmentos por medio perfil
  const K = NH * 2; // vértices por sección (anillo cerrado)
  const M = zs.length;
  const tOf = (k: number) => (k <= NH ? k / NH : 2 - k / NH);

  // Malla completa indexada para obtener normales suaves y continuas.
  const positions = new Float32Array(M * K * 3);
  zs.forEach((z, j) => {
    const half = halfSection(z).getPoints(NH);
    for (let k = 0; k < K; k++) {
      const p = k <= NH ? half[k]! : half[2 * NH - k]!;
      positions.set([k <= NH ? p.x : -p.x, p.y, z], (j * K + k) * 3);
    }
  });
  const vid = (j: number, k: number) => j * K + (k % K);
  const quads: Array<[number, number, number, number]> = [];
  for (let j = 0; j < M - 1; j++) {
    for (let k = 0; k < K; k++) quads.push([vid(j, k), vid(j + 1, k), vid(j + 1, k + 1), vid(j, k + 1)]);
  }
  const P = (i: number) => new THREE.Vector3(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);

  // Sentido de los triángulos: normales hacia fuera (lado izquierdo → +X).
  const probe = quads[Math.floor(M / 2) * K + Math.floor(NH / 2)]!;
  const [a, b, c] = [P(probe[0]), P(probe[1]), P(probe[2])];
  const flip = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).x < 0;
  const tris = (q: [number, number, number, number]) =>
    flip ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]];

  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  full.setIndex(quads.flatMap(tris));
  full.computeVertexNormals();
  const normals = full.getAttribute('normal') as THREE.BufferAttribute;
  const N = (i: number) => new THREE.Vector3(normals.getX(i), normals.getY(i), normals.getZ(i));

  // Etiqueta de cada cuadrilátero.
  const labels: Label[] = quads.map((q, qi) => {
    const center = q.reduce((acc, i) => acc.add(P(i)), new THREE.Vector3()).multiplyScalar(0.25);
    const k = qi % K;
    return classify(center, (tOf(k) + tOf(k + 1)) / 2);
  });

  // Una malla por etiqueta, con las normales de la superficie completa.
  const groups = new Map<Label, number[]>();
  quads.forEach((q, qi) => {
    const label = labels[qi]!;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(...tris(q));
  });
  for (const [label, idx] of groups) {
    const pos = new Float32Array(idx.length * 3);
    const nor = new Float32Array(idx.length * 3);
    idx.forEach((v, i) => {
      pos.set([positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!], i * 3);
      nor.set([normals.getX(v), normals.getY(v), normals.getZ(v)], i * 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const isGlass = label === 'glass' || label === 'parabrisas';
    const isHeadlight = label === 'faro_izquierdo' || label === 'faro_derecho';
    const mat = isGlass
      ? material(COLOR.glass, { roughness: 0.25, metalness: 0.2 })
      : isHeadlight
        ? material(COLOR.headlight, { roughness: 0.3, metalness: 0.1 })
        : label === 'taillight'
          ? material(COLOR.taillight, { roughness: 0.35, emissive: COLOR.taillight, emissiveIntensity: 0.25 })
          : material(COLOR.body);
    const decorative = label === 'body' || label === 'glass' || label === 'taillight';
    addMesh(root, parts, geo, mat, decorative ? undefined : label);
  }

  // Juntas entre piezas: líneas finas donde cambia la etiqueta.
  const seam: number[] = [];
  const edge = (u: number, v: number) => {
    for (const i of [u, v]) {
      const p = P(i).addScaledVector(N(i), 0.003);
      seam.push(p.x, p.y, p.z);
    }
  };
  const visible = (l: Label) => l !== 'body';
  for (let j = 0; j < M - 1; j++) {
    for (let k = 0; k < K; k++) {
      const here = labels[j * K + k]!;
      const next = labels[j * K + ((k + 1) % K)]!;
      if (here !== next && visible(here) && visible(next)) edge(vid(j, k + 1), vid(j + 1, k + 1));
      if (j < M - 2) {
        const ahead = labels[(j + 1) * K + k]!;
        if (here !== ahead && visible(here) && visible(ahead)) edge(vid(j + 1, k), vid(j + 1, k + 1));
      }
    }
  }
  full.dispose();
  const seamGeo = new THREE.BufferGeometry();
  seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seam, 3));
  const seams = new THREE.LineSegments(seamGeo, new THREE.LineBasicMaterial({ color: COLOR.seam, transparent: true, opacity: 0.45 }));
  seams.raycast = () => {}; // no interfiere con la selección ni con la oclusión
  root.add(seams);

  // Retrovisores: carcasas suaves.
  for (const [sign, part] of [
    [1, 'retrovisor_izquierdo'],
    [-1, 'retrovisor_derecho'],
  ] as const) {
    const z = 0.78;
    const base = halfWidth(z) * 0.86;
    const y = shoulder(z) + 0.09;
    const shell = new THREE.SphereGeometry(1, 24, 16);
    shell.scale(0.11, 0.065, 0.1);
    shell.translate(sign * (base + 0.13), y, z);
    const arm = new THREE.CylinderGeometry(0.018, 0.022, 0.14, 10);
    arm.rotateZ(Math.PI / 2);
    arm.translate(sign * (base + 0.05), y - 0.03, z + 0.01);
    addMesh(root, parts, shell, material(COLOR.body), part);
    addMesh(root, parts, arm, material(COLOR.body), part);
  }

  // Tiradores enrasados en las puertas (decorativos).
  const handleGeo = new THREE.CapsuleGeometry(0.014, 0.11, 4, 10);
  handleGeo.rotateX(Math.PI / 2);
  const handleMat = material(COLOR.handle, { roughness: 0.35, metalness: 0.4 });
  for (const sign of [1, -1]) {
    for (const z of [0.3, -0.62]) {
      addMesh(root, parts, handleGeo, handleMat).position.set(sign * (halfWidth(z) * 0.99 + 0.004), shoulder(z) - 0.12, z);
    }
  }

  // Pasos de rueda (interior oscuro) y ruedas.
  for (const wz of [WHEEL_Z, -WHEEL_Z]) {
    const well = new THREE.BoxGeometry(1.2, 0.5, ARCH_R * 2 - 0.04);
    well.translate(0, 0.52, wz);
    addMesh(root, parts, well, material(COLOR.well, { roughness: 0.9 }));
  }
  const tireGeo = new THREE.LatheGeometry(
    [
      [0.2, -0.12],
      [0.3, -0.12],
      [0.335, -0.1],
      [WHEEL_R, -0.06],
      [WHEEL_R, 0.06],
      [0.335, 0.1],
      [0.3, 0.12],
      [0.2, 0.12],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    40,
  );
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.2, 32);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = material(COLOR.tire, { roughness: 0.85, side: THREE.DoubleSide });
  const rimMat = material(COLOR.rim, { roughness: 0.4, metalness: 0.3 });
  for (const x of [0.74, -0.74]) {
    for (const z of [WHEEL_Z, -WHEEL_Z]) {
      addMesh(root, parts, tireGeo, tireMat).position.set(x, WHEEL_R, z);
      addMesh(root, parts, rimGeo, rimMat).position.set(x + Math.sign(x) * 0.012, WHEEL_R, z);
    }
  }

  return { root, parts };
}

function addMesh(
  root: THREE.Group,
  parts: Map<VehiclePart, THREE.Mesh[]>,
  geo: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial,
  part?: VehiclePart,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  if (part) {
    mesh.name = part;
    mesh.userData.part = part;
    mesh.userData.baseColor = mat.color.clone();
    parts.set(part, [...(parts.get(part) ?? []), mesh]);
  }
  root.add(mesh);
  return mesh;
}

/**
 * Dirección "hacia fuera" de cada pieza, usada para apoyar los marcadores
 * sobre su superficie y desplazar varios marcadores de una misma pieza.
 */
export const PART_NORMALS: Record<VehiclePart, [number, number, number]> = {
  parachoques_delantero: [0, 0, 1],
  faro_izquierdo: [0.3, 0.2, 1],
  faro_derecho: [-0.3, 0.2, 1],
  capo: [0, 1, 0.1],
  parabrisas: [0, 0.8, 0.6],
  techo: [0, 1, 0],
  maletero: [0, 1, -0.2],
  parachoques_trasero: [0, 0, -1],
  aleta_delantera_izquierda: [1, 0, 0],
  puerta_delantera_izquierda: [1, 0, 0],
  puerta_trasera_izquierda: [1, 0, 0],
  aleta_trasera_izquierda: [1, 0, 0],
  retrovisor_izquierdo: [1, 0, 0],
  aleta_delantera_derecha: [-1, 0, 0],
  puerta_delantera_derecha: [-1, 0, 0],
  puerta_trasera_derecha: [-1, 0, 0],
  aleta_trasera_derecha: [-1, 0, 0],
  retrovisor_derecho: [-1, 0, 0],
};
