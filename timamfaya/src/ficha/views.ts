import type { Vista, Zona } from './types';
import { ZONE_SPECS } from './zones';

/** Re-exported for modules that import labels from here. */
export { tipoLabel, SEVERIDAD_LABEL, ESTADO_LABEL } from './labels';

/**
 * `zonas_sin_ver` lists VIEWS (8 VISTAS), not zones. A zone is unseen iff every view
 * that can see it (`ZONE_SPECS[z].views`) is missing from the video.
 */
export function unseenZones(vistasSinVer: Vista[] | undefined): Zona[] {
  if (!vistasSinVer?.length) return [];
  const missing = new Set<string>(vistasSinVer);
  return (Object.keys(ZONE_SPECS) as Zona[]).filter((z) => ZONE_SPECS[z].views.every((v) => missing.has(v)));
}
