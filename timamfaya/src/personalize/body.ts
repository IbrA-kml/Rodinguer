import type { BodyType } from '@/viewer/contract';

/**
 * Body variants of the single generic sedan GLB, as non-uniform scale factors
 * (x = width, y = height, z = length). An honest approximation: same mesh, other proportions.
 */
export const BODY_PRESETS: Record<BodyType, { label: string; scale: [number, number, number] }> = {
  sedan: { label: 'Berlina', scale: [1, 1, 1] },
  familiar: { label: 'Familiar', scale: [1, 1.04, 1.06] },
  compacte: { label: 'Compacte', scale: [0.97, 1.02, 0.86] },
  suv: { label: 'SUV', scale: [1.04, 1.2, 1.0] },
};

/** Maps the ficha's free-text `carroceria` to a preset, or null if unknown/empty. */
export function bodyTypeFromFicha(carroceria: string | undefined | null): BodyType | null {
  const c = (carroceria ?? '').toLowerCase();
  if (!c) return null;
  if (/(familiar|ranchera|break|wagon|estate)/.test(c)) return 'familiar';
  if (/(suv|todoterreno|4x4|crossover)/.test(c)) return 'suv';
  if (/(compact|utilitari|hatch|urbano)/.test(c)) return 'compacte';
  if (/(sedan|berlina|turismo)/.test(c)) return 'sedan';
  return null;
}
