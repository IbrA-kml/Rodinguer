import * as THREE from 'three';
import { ZONAS, type Zona } from '@/ficha/types';
import { ZONE_SPECS, type ZoneHost } from '@/ficha/zones';
import type { ZoneBoxes } from './useZoneBoxes';

/** Zones hosted by each mesh host (computed once from ZONE_SPECS). */
const ZONES_BY_HOST = new Map<ZoneHost, Zona[]>();
for (const zona of ZONAS) {
  for (const h of ZONE_SPECS[zona].hosts) ZONES_BY_HOST.set(h, [...(ZONES_BY_HOST.get(h) ?? []), zona]);
}
export const zonesOfHost = (host: ZoneHost): Zona[] => ZONES_BY_HOST.get(host) ?? [];

const frac = (x: number, a: number, b: number) => (b - a > 1e-6 ? (x - a) / (b - a) : 0.5);
const inRange = (t: number, r?: [number, number]) => !r || (t >= r[0] - 1e-6 && t <= r[1] + 1e-6);

/**
 * Resolves the AI zone under a tap on the car.
 *  - Split bumpers: third picked from the hit x (u 0 = car's left = +X).
 *  - Doors: bottom 14 % of the side's door box → sill (estribo).
 *  - Glass: rear crop → rear window; side windows → the door under them.
 *  - Leftover body mesh / unknown → null.
 */
export function pickZone(host: ZoneHost | undefined, point: THREE.Vector3, boxes: ZoneBoxes): Zona | null {
  if (!host) return null;
  const candidates = zonesOfHost(host);
  if (candidates.length === 1 && !ZONE_SPECS[candidates[0]].zCrop) return candidates[0];

  if (host === 'glass') {
    const box = boxes.hosts.get('glass');
    if (!box) return null;
    const zT = frac(point.z, box.min.z, box.max.z); // 0 = rear end
    const rear = candidates.find((z) => inRange(zT, ZONE_SPECS[z].zCrop));
    if (rear) return rear;
    return doorUnder(point, boxes);
  }

  for (const zona of candidates) {
    const spec = ZONE_SPECS[zona];
    const box = unionBox(spec.hosts, boxes);
    if (!box) continue;
    const vT = frac(point.y, box.min.y, box.max.y);
    let uT: number;
    switch (spec.axis) {
      case 'lateral_left':
      case 'lateral_right':
        uT = frac(point.z, box.max.z, box.min.z); // 0 = front
        break;
      default:
        uT = frac(point.x, box.max.x, box.min.x); // 0 = car's left (+X)
    }
    // Strip zones (vRange) are tested first because they overlap their parent panel.
    if (spec.vRange && inRange(vT, spec.vRange) && inRange(uT, spec.uRange)) return zona;
  }
  for (const zona of candidates) {
    const spec = ZONE_SPECS[zona];
    if (spec.vRange) continue;
    if (!spec.uRange) return zona;
    const box = unionBox(spec.hosts, boxes);
    if (!box) continue;
    const uT = THREE.MathUtils.clamp(frac(point.x, box.max.x, box.min.x), 0, 1);
    if (inRange(uT, spec.uRange)) return zona;
  }
  return null;
}

function unionBox(hosts: ZoneHost[], boxes: ZoneBoxes): THREE.Box3 | null {
  const u = new THREE.Box3();
  hosts.forEach((h) => {
    const b = boxes.hosts.get(h);
    if (b) u.union(b);
  });
  return u.isEmpty() ? null : u;
}

const DOORS: Zona[] = ['puerta_delantera_izq', 'puerta_trasera_izq', 'puerta_delantera_dch', 'puerta_trasera_dch'];

function doorUnder(point: THREE.Vector3, boxes: ZoneBoxes): Zona | null {
  const left = point.x > 0; // +X = driver's left
  for (const zona of DOORS) {
    const spec = ZONE_SPECS[zona];
    if ((spec.axis === 'lateral_left') !== left) continue;
    const box = unionBox(spec.hosts, boxes);
    if (box && point.z >= box.min.z && point.z <= box.max.z) return zona;
  }
  return null;
}
