import { DAMAGE_TYPE_LABEL, VEHICLE_PART_LABEL } from '@/legacy/labels';
import type { Damage } from '@/legacy/types';
import type { ViewerMarker } from './types';

/**
 * Traduce los daños de una inspección a marcadores del visor.
 * Es el único punto que une los datos de incidencias con el visor 3D.
 */
export function damagesToMarkers(damages: Damage[]): ViewerMarker[] {
  return damages.map((d) => ({
    id: d.id,
    part: d.part,
    severity: d.severity,
    label: `${DAMAGE_TYPE_LABEL[d.type]} · ${VEHICLE_PART_LABEL[d.part]}`,
    position: d.position,
    dimmed: d.status === 'descartada',
  }));
}
