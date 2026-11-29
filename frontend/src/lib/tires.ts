import type { TirePosition, TreadDepthResult } from '@/data/types';

/**
 * Umbrales iguales a los del informe PDF del backend (backend/README.md):
 * < 1,6 mm sustitución urgente (mínimo legal), 1,6–2,9 mm cambio preventivo,
 * >= 3,0 mm estado correcto.
 */
export const NEW_TREAD_MM = 8;
export const LEGAL_MIN_MM = 1.6;
export const PREVENTIVE_MM = 3;
/** Diferencia entre zonas a partir de la cual el desgaste es irregular. */
export const UNEVEN_MM = 1.5;

export type Health = 'ok' | 'warn' | 'critical' | 'none';

export const POSITIONS: TirePosition[] = ['front_left', 'front_right', 'rear_left', 'rear_right'];
export const POSITION_LABEL: Record<TirePosition, string> = {
  front_left: 'Delantero izquierdo',
  front_right: 'Delantero derecho',
  rear_left: 'Trasero izquierdo',
  rear_right: 'Trasero derecho',
};
export const POSITION_SHORT: Record<TirePosition, string> = {
  front_left: 'Del. izq.',
  front_right: 'Del. der.',
  rear_left: 'Tras. izq.',
  rear_right: 'Tras. der.',
};
export const HEALTH_LABEL: Record<Health, string> = {
  ok: 'Correcto',
  warn: 'Cambio preventivo',
  critical: 'Cambio urgente',
  none: 'Sin medir',
};

export const ZONES = [
  ['inner_mm', 'Interior', 'Int.'],
  ['center_mm', 'Centro', 'Cen.'],
  ['outer_mm', 'Exterior', 'Ext.'],
] as const;

export function depthHealth(mm: number | null | undefined): Health {
  if (mm == null) return 'none';
  if (mm < LEGAL_MIN_MM) return 'critical';
  if (mm < PREVENTIVE_MM) return 'warn';
  return 'ok';
}

function measured(t: TreadDepthResult): number[] {
  return [t.inner_mm, t.center_mm, t.outer_mm].filter((v): v is number => v != null);
}

export function minDepth(t: TreadDepthResult): number | null {
  const m = measured(t);
  return m.length ? Math.min(...m) : null;
}

export function isUneven(t: TreadDepthResult): boolean {
  const m = measured(t);
  return m.length >= 2 && Math.max(...m) - Math.min(...m) >= UNEVEN_MM;
}

/** Vida útil restante (0-1) entre el mínimo legal y un neumático nuevo, por la zona más gastada. */
export function lifeRatio(t: TreadDepthResult): number | null {
  const min = minDepth(t);
  if (min == null) return null;
  return Math.min(1, Math.max(0, (min - LEGAL_MIN_MM) / (NEW_TREAD_MM - LEGAL_MIN_MM)));
}

export function tireHealth(t: TreadDepthResult): Health {
  const h = depthHealth(minDepth(t));
  return h === 'ok' && isUneven(t) ? 'warn' : h;
}

export const formatDepth = (mm: number) => mm.toFixed(1).replace('.', ',');
