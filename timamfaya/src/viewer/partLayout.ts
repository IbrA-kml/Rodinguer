import type { VehiclePart } from '@/legacy/types';

/**
 * Zonas de cada pieza en el esquema 2D provisional (vista cenital, frontal
 * arriba, viewBox 0 0 220 420). Solo lo usa el esquema; el visor 3D usará los
 * nodos del GLB definidos en modelConfig.ts.
 */
export const PART_ZONES: Record<VehiclePart, { x: number; y: number; w: number; h: number; r?: number }> = {
  parachoques_delantero: { x: 56, y: 18, w: 108, h: 20, r: 10 },
  faro_izquierdo: { x: 52, y: 40, w: 26, h: 14, r: 5 },
  faro_derecho: { x: 142, y: 40, w: 26, h: 14, r: 5 },
  capo: { x: 80, y: 40, w: 60, h: 78, r: 8 },
  aleta_delantera_izquierda: { x: 44, y: 56, w: 34, h: 62, r: 6 },
  aleta_delantera_derecha: { x: 142, y: 56, w: 34, h: 62, r: 6 },
  parabrisas: { x: 64, y: 122, w: 92, h: 40, r: 8 },
  retrovisor_izquierdo: { x: 24, y: 128, w: 18, h: 12, r: 4 },
  retrovisor_derecho: { x: 178, y: 128, w: 18, h: 12, r: 4 },
  puerta_delantera_izquierda: { x: 44, y: 122, w: 18, h: 82, r: 4 },
  puerta_delantera_derecha: { x: 158, y: 122, w: 18, h: 82, r: 4 },
  techo: { x: 64, y: 166, w: 92, h: 104, r: 8 },
  puerta_trasera_izquierda: { x: 44, y: 208, w: 18, h: 80, r: 4 },
  puerta_trasera_derecha: { x: 158, y: 208, w: 18, h: 80, r: 4 },
  aleta_trasera_izquierda: { x: 44, y: 292, w: 34, h: 64, r: 6 },
  aleta_trasera_derecha: { x: 142, y: 292, w: 34, h: 64, r: 6 },
  maletero: { x: 80, y: 274, w: 60, h: 82, r: 8 },
  parachoques_trasero: { x: 56, y: 360, w: 108, h: 22, r: 10 },
  piloto_izquierdo: { x: 50, y: 346, w: 28, h: 10, r: 4 },
  piloto_derecho: { x: 142, y: 346, w: 28, h: 10, r: 4 },
  llanta_delantera_izquierda: { x: 30, y: 66, w: 12, h: 46, r: 4 },
  llanta_delantera_derecha: { x: 178, y: 66, w: 12, h: 46, r: 4 },
  llanta_trasera_izquierda: { x: 30, y: 300, w: 12, h: 46, r: 4 },
  llanta_trasera_derecha: { x: 178, y: 300, w: 12, h: 46, r: 4 },
};

export function zoneCenter(part: VehiclePart): { cx: number; cy: number } {
  const z = PART_ZONES[part];
  return { cx: z.x + z.w / 2, cy: z.y + z.h / 2 };
}
