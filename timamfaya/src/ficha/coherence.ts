import { VISTAS, type Dano, type Vista } from './types';
import { ZONE_SPECS } from './zones';

/**
 * The AI picks the zone (part model or geometry) and, separately, the view of the frame.
 * When the zone cannot be seen from that view, the two models contradict each other
 * (seen on real data: hood labelled "porton" in a side view). We don't guess the right
 * zone: we flag it for review. Returns the conflicting view, or null if coherent/unknown.
 */
export function zoneViewConflict(d: Pick<Dano, 'zona'> & { vista?: unknown }): Vista | null {
  const vista = d.vista;
  if (typeof vista !== 'string' || !(VISTAS as readonly string[]).includes(vista)) return null;
  const spec = ZONE_SPECS[d.zona];
  if (!spec) return null;
  return spec.views.includes(vista as Vista) ? null : (vista as Vista);
}
