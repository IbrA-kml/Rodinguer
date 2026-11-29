import type { VehiclePart as GlbPart } from '@/legacy/types';
import type { Vista, Zona } from './types';

/**
 * Explicit mapping of the 31 AI zones (`ia360/zonas.json`) onto:
 *  - the GLB meshes of the viewer (`part__<GlbPart>` nodes, 24 Spanish ids of feat/frontend-ui),
 *  - the 22 frozen `VehiclePart` ids of docs/CONTRACTS.md.
 *
 * Vehicle frame of the viewer: +X = driver's LEFT, +Y = up, +Z = front.
 * Left/right are always seen from the driver's seat.
 */

/** The 22 ids of docs/CONTRACTS.md §1.3. */
export type ContractPart =
  | 'hood' | 'roof' | 'trunk' | 'front_bumper' | 'rear_bumper'
  | 'front_left_door' | 'front_right_door' | 'rear_left_door' | 'rear_right_door'
  | 'front_left_fender' | 'front_right_fender' | 'rear_left_quarter' | 'rear_right_quarter'
  | 'left_mirror' | 'right_mirror'
  | 'front_left_wheel' | 'front_right_wheel' | 'rear_left_wheel' | 'rear_right_wheel'
  | 'left_headlight' | 'right_headlight'
  | 'other';

/** GLB host of a zone: a part node, or the shared glass mesh (no rear-window part in the GLB). */
export type ZoneHost = GlbPart | 'glass';

/**
 * How (u, v) map onto the zone (ia360/CONTRATO.md):
 *  - lateral:     u 0 = front end → 1 = rear end; v 0 = bottom → 1 = top. Outer face at ±X.
 *  - front/rear:  u 0 = car's left → 1 = car's right; v 0 = bottom → 1 = top. Face at +Z / −Z.
 *  - top:         u 0 = car's left → 1 = car's right; v 0 = front → 1 = rear. Face at +Y.
 */
export type ZoneAxis = 'lateral_left' | 'lateral_right' | 'front' | 'rear' | 'top';

export interface ZoneSpec {
  zona: Zona;
  /** Meshes whose union bounding box hosts the zone. */
  hosts: ZoneHost[];
  axis: ZoneAxis;
  /** Sub-range of the host box the zone occupies along u (split bumpers) — default [0, 1]. */
  uRange?: [number, number];
  /** Sub-range along v (sills = bottom strip of the doors) — default [0, 1]. */
  vRange?: [number, number];
  /** Crop of the host box along the car length, 0 = rear end → 1 = front end (rear window in glass). */
  zCrop?: [number, number];
  contract: ContractPart;
  /** Catalan label for the mechanic. */
  label: string;
  /** Views of the 360° video that can see this zone. */
  views: Vista[];
}

const third = (i: number): [number, number] => [i / 3, (i + 1) / 3];

export const ZONE_SPECS: Record<Zona, ZoneSpec> = {
  capo: { zona: 'capo', hosts: ['capo'], axis: 'top', contract: 'hood', label: 'Capó', views: ['frontal', 'frontal_izq', 'frontal_dch'] },
  techo: { zona: 'techo', hosts: ['techo'], axis: 'top', contract: 'roof', label: 'Sostre', views: ['lateral_izq', 'lateral_dch', 'frontal_izq', 'frontal_dch', 'trasera_izq', 'trasera_dch'] },
  porton: { zona: 'porton', hosts: ['maletero'], axis: 'rear', contract: 'trunk', label: 'Portó / maleter', views: ['trasera', 'trasera_izq', 'trasera_dch'] },
  luna_delantera: { zona: 'luna_delantera', hosts: ['parabrisas'], axis: 'front', contract: 'other', label: 'Parabrisa', views: ['frontal', 'frontal_izq', 'frontal_dch'] },
  luna_trasera: { zona: 'luna_trasera', hosts: ['glass'], axis: 'rear', zCrop: [0, 0.32], contract: 'other', label: 'Lluna posterior', views: ['trasera', 'trasera_izq', 'trasera_dch'] },

  paragolpes_delantero_izq: { zona: 'paragolpes_delantero_izq', hosts: ['parachoques_delantero'], axis: 'front', uRange: third(0), contract: 'front_bumper', label: 'Para-xocs davanter (esquerra)', views: ['frontal', 'frontal_izq'] },
  paragolpes_delantero_centro: { zona: 'paragolpes_delantero_centro', hosts: ['parachoques_delantero'], axis: 'front', uRange: third(1), contract: 'front_bumper', label: 'Para-xocs davanter (centre)', views: ['frontal'] },
  paragolpes_delantero_dch: { zona: 'paragolpes_delantero_dch', hosts: ['parachoques_delantero'], axis: 'front', uRange: third(2), contract: 'front_bumper', label: 'Para-xocs davanter (dreta)', views: ['frontal', 'frontal_dch'] },
  paragolpes_trasero_izq: { zona: 'paragolpes_trasero_izq', hosts: ['parachoques_trasero'], axis: 'rear', uRange: third(0), contract: 'rear_bumper', label: 'Para-xocs posterior (esquerra)', views: ['trasera', 'trasera_izq'] },
  paragolpes_trasero_centro: { zona: 'paragolpes_trasero_centro', hosts: ['parachoques_trasero'], axis: 'rear', uRange: third(1), contract: 'rear_bumper', label: 'Para-xocs posterior (centre)', views: ['trasera'] },
  paragolpes_trasero_dch: { zona: 'paragolpes_trasero_dch', hosts: ['parachoques_trasero'], axis: 'rear', uRange: third(2), contract: 'rear_bumper', label: 'Para-xocs posterior (dreta)', views: ['trasera', 'trasera_dch'] },

  aleta_delantera_izq: { zona: 'aleta_delantera_izq', hosts: ['aleta_delantera_izquierda'], axis: 'lateral_left', contract: 'front_left_fender', label: 'Aleta davantera esquerra', views: ['frontal_izq', 'lateral_izq'] },
  aleta_delantera_dch: { zona: 'aleta_delantera_dch', hosts: ['aleta_delantera_derecha'], axis: 'lateral_right', contract: 'front_right_fender', label: 'Aleta davantera dreta', views: ['frontal_dch', 'lateral_dch'] },
  aleta_trasera_izq: { zona: 'aleta_trasera_izq', hosts: ['aleta_trasera_izquierda'], axis: 'lateral_left', contract: 'rear_left_quarter', label: 'Aleta posterior esquerra', views: ['trasera_izq', 'lateral_izq'] },
  aleta_trasera_dch: { zona: 'aleta_trasera_dch', hosts: ['aleta_trasera_derecha'], axis: 'lateral_right', contract: 'rear_right_quarter', label: 'Aleta posterior dreta', views: ['trasera_dch', 'lateral_dch'] },

  puerta_delantera_izq: { zona: 'puerta_delantera_izq', hosts: ['puerta_delantera_izquierda'], axis: 'lateral_left', contract: 'front_left_door', label: 'Porta davantera esquerra', views: ['lateral_izq', 'frontal_izq'] },
  puerta_delantera_dch: { zona: 'puerta_delantera_dch', hosts: ['puerta_delantera_derecha'], axis: 'lateral_right', contract: 'front_right_door', label: 'Porta davantera dreta', views: ['lateral_dch', 'frontal_dch'] },
  puerta_trasera_izq: { zona: 'puerta_trasera_izq', hosts: ['puerta_trasera_izquierda'], axis: 'lateral_left', contract: 'rear_left_door', label: 'Porta posterior esquerra', views: ['lateral_izq', 'trasera_izq'] },
  puerta_trasera_dch: { zona: 'puerta_trasera_dch', hosts: ['puerta_trasera_derecha'], axis: 'lateral_right', contract: 'rear_right_door', label: 'Porta posterior dreta', views: ['lateral_dch', 'trasera_dch'] },

  // No sill mesh in the GLB: bottom strip of both doors on that side.
  estribo_izq: { zona: 'estribo_izq', hosts: ['puerta_delantera_izquierda', 'puerta_trasera_izquierda'], axis: 'lateral_left', vRange: [0, 0.14], contract: 'other', label: 'Estrep esquerre', views: ['lateral_izq'] },
  estribo_dch: { zona: 'estribo_dch', hosts: ['puerta_delantera_derecha', 'puerta_trasera_derecha'], axis: 'lateral_right', vRange: [0, 0.14], contract: 'other', label: 'Estrep dret', views: ['lateral_dch'] },

  retrovisor_izq: { zona: 'retrovisor_izq', hosts: ['retrovisor_izquierdo'], axis: 'lateral_left', contract: 'left_mirror', label: 'Retrovisor esquerre', views: ['frontal_izq', 'lateral_izq', 'frontal'] },
  retrovisor_dch: { zona: 'retrovisor_dch', hosts: ['retrovisor_derecho'], axis: 'lateral_right', contract: 'right_mirror', label: 'Retrovisor dret', views: ['frontal_dch', 'lateral_dch', 'frontal'] },

  faro_izq: { zona: 'faro_izq', hosts: ['faro_izquierdo'], axis: 'front', contract: 'left_headlight', label: 'Far esquerre', views: ['frontal', 'frontal_izq'] },
  faro_dch: { zona: 'faro_dch', hosts: ['faro_derecho'], axis: 'front', contract: 'right_headlight', label: 'Far dret', views: ['frontal', 'frontal_dch'] },
  piloto_izq: { zona: 'piloto_izq', hosts: ['piloto_izquierdo'], axis: 'rear', contract: 'other', label: 'Pilot posterior esquerre', views: ['trasera', 'trasera_izq'] },
  piloto_dch: { zona: 'piloto_dch', hosts: ['piloto_derecho'], axis: 'rear', contract: 'other', label: 'Pilot posterior dret', views: ['trasera', 'trasera_dch'] },

  llanta_delantera_izq: { zona: 'llanta_delantera_izq', hosts: ['llanta_delantera_izquierda'], axis: 'lateral_left', contract: 'front_left_wheel', label: 'Llanta davantera esquerra', views: ['frontal_izq', 'lateral_izq'] },
  llanta_delantera_dch: { zona: 'llanta_delantera_dch', hosts: ['llanta_delantera_derecha'], axis: 'lateral_right', contract: 'front_right_wheel', label: 'Llanta davantera dreta', views: ['frontal_dch', 'lateral_dch'] },
  llanta_trasera_izq: { zona: 'llanta_trasera_izq', hosts: ['llanta_trasera_izquierda'], axis: 'lateral_left', contract: 'rear_left_wheel', label: 'Llanta posterior esquerra', views: ['trasera_izq', 'lateral_izq'] },
  llanta_trasera_dch: { zona: 'llanta_trasera_dch', hosts: ['llanta_trasera_derecha'], axis: 'lateral_right', contract: 'rear_right_wheel', label: 'Llanta posterior dreta', views: ['trasera_dch', 'lateral_dch'] },
};
