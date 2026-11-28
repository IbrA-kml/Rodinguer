import type { DamageMarker } from '@/viewer/contract';
import type { Ficha } from './types';

export interface MarkersResult { markers: DamageMarker[]; warnings: string[] }
/** STUB — data module. `thumbUrl` is built with `fileUrl(path)` when given. */
export function fichaToMarkers(_ficha: Ficha, _fileUrl?: (relPath: string) => string): MarkersResult {
  throw new Error('TODO data module');
}
