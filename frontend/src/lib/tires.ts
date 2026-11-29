import type { TirePosition, TreadDepthResult } from '@/data/types';

/**
 * Semáforo del reto (presentación de Rodi, nivel 3): < 1,6 mm ilegal (mínimo legal en
 * España), 1,6–3 mm cambiar, 3–4 mm planificar el cambio, >= 4 mm correcto; nuevo ≈ 8 mm.
 */
export const NEW_TREAD_MM = 8;
export const LEGAL_MIN_MM = 1.6;
export const PREVENTIVE_MM = 3;
export const PLAN_MM = 4;
/** Diferencia entre zonas a partir de la cual el desgaste es irregular. */
export const UNEVEN_MM = 1.5;

export type Health = 'ok' | 'plan' | 'warn' | 'critical' | 'none';

export const POSITIONS: TirePosition[] = ['front_left', 'front_right', 'rear_left', 'rear_right'];
export const POSITION_LABEL: Record<TirePosition, string> = {
  front_left: 'Davanter esquerre',
  front_right: 'Davanter dret',
  rear_left: 'Posterior esquerre',
  rear_right: 'Posterior dret',
};
export const POSITION_SHORT: Record<TirePosition, string> = {
  front_left: 'Del. izq.',
  front_right: 'Del. der.',
  rear_left: 'Tras. izq.',
  rear_right: 'Tras. der.',
};
export const HEALTH_LABEL: Record<Health, string> = {
  ok: 'Correcto',
  plan: 'Planifica el canvi',
  warn: 'Canvia',
  critical: 'Il·legal',
  none: 'Sense mesurar',
};

export const ZONES = [
  ['inner_mm', 'Interior', 'Int.'],
  ['center_mm', 'Centre', 'Cen.'],
  ['outer_mm', 'Exterior', 'Ext.'],
] as const;

export function depthHealth(mm: number | null | undefined): Health {
  if (mm == null) return 'none';
  if (mm < LEGAL_MIN_MM) return 'critical';
  if (mm < PREVENTIVE_MM) return 'warn';
  if (mm < PLAN_MM) return 'plan';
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

/**
 * Vida útil restante (0-1) hasta el límite legal de España (1,6 mm), por la zona más gastada:
 * 1 = neumático nuevo (8 mm), 0 = en el límite legal o por debajo.
 */
export function lifeRatio(t: TreadDepthResult): number | null {
  const min = minDepth(t);
  if (min == null) return null;
  return Math.min(1, Math.max(0, (min - LEGAL_MIN_MM) / (NEW_TREAD_MM - LEGAL_MIN_MM)));
}

export function tireHealth(t: TreadDepthResult): Health {
  // sin mm medidos pero con intervalo estimado: semáforo prudente por su extremo bajo
  if (minDepth(t) == null && t.interval_estimate) return depthHealth(t.interval_estimate.low_mm);
  const h = depthHealth(minDepth(t));
  // desgaste irregular con dibujo de sobra: planificar (revisar alineación/presión)
  return (h === 'ok' || h === 'plan') && isUneven(t) ? (h === 'ok' ? 'plan' : 'warn') : h;
}

export const formatDepth = (mm: number) => mm.toFixed(1).replace('.', ',');

/** «3–4 mm» del intervalo estimado (experimental), o null. */
export function intervalText(t: TreadDepthResult): string | null {
  const i = t.interval_estimate;
  return i ? `${formatDepth(i.low_mm).replace(',0', '')}–${formatDepth(i.high_mm).replace(',0', '')}` : null;
}
