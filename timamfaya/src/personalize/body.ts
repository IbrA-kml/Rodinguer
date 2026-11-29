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

/** Sane range of the per-axis fit: a bad measurement must not produce a crazy shape. */
const FIT_MIN = 0.65; // game-style templates (Kenney) are ~30 % wider than real cars
const FIT_MAX = 1.3;

/**
 * Per-axis scale that makes the normalised generic car (`glb`, metres) match the measured box
 * of the real car. Width/height are ratios (clamped); length stays 1 (both are 4.5 m by contract).
 */
export function fitBodyScale(
  measured: { width: number; height: number },
  glb: { width: number; height: number },
): [number, number, number] {
  const ratio = (m: number, g: number) => {
    const r = m / g;
    return Number.isFinite(r) && r > 0 ? Math.min(FIT_MAX, Math.max(FIT_MIN, r)) : 1;
  };
  return [ratio(measured.width, glb.width), ratio(measured.height, glb.height), 1];
}
