import type { Tire, TireDepth, TireStatus } from '@/data/types';

/** Profundidad mínima legal del dibujo en España (mm). */
export const LEGAL_MIN_DEPTH_MM = 1.6;
/** Por debajo de este valor se recomienda vigilar el neumático (mm). */
export const WARNING_DEPTH_MM = 3;
/** Profundidad de un neumático nuevo de turismo, para escalar las barras (mm). */
export const NEW_TIRE_DEPTH_MM = 8;

export function minDepth(depth: TireDepth): number {
  return Math.min(depth.inner, depth.center, depth.outer);
}

export function depthStatus(mm: number): TireStatus {
  if (mm < LEGAL_MIN_DEPTH_MM) return 'sustituir';
  if (mm < WARNING_DEPTH_MM) return 'atencion';
  return 'correcto';
}

export function tireStatus(tire: Tire): TireStatus {
  return depthStatus(minDepth(tire.depth));
}

/** Diferencia entre hombros: indica desgaste irregular (alineación, presión). */
export function irregularWear(depth: TireDepth): boolean {
  return Math.abs(depth.inner - depth.outer) >= 1.5;
}
