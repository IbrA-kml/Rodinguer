import type { DamageMarker } from '@/viewer/contract';
import type { Estado, Ficha, Severidad, Zona } from './types';
import { SURE_CONFIDENCE } from './types';
import { ZONE_SPECS } from './zones';
import { tipoLabel } from './labels';
import { zoneViewConflict } from './coherence';

export interface MarkersResult { markers: DamageMarker[]; warnings: string[] }

const SEVERIDADES: readonly Severidad[] = ['alta', 'media', 'baja'];
const ESTADOS: readonly Estado[] = ['confirmado', 'pendiente_verificar'];

const isZona = (z: unknown): z is Zona => typeof z === 'string' && Object.prototype.hasOwnProperty.call(ZONE_SPECS, z);
const nonEmpty = (s: unknown): s is string => typeof s === 'string' && s.trim() !== '';

/**
 * One marker per `ficha.danos` entry (`filtrados` are panel-gap false positives: never drawn).
 * Never invents a position: unknown zones are skipped, bad u/v fall back to the zone centre
 * (as ia360/CONTRATO.md says) and every fallback is reported in `warnings`.
 * `thumbUrl` is built with `fileUrl(recorte)` when both exist. `matricula` is never read.
 */
export function fichaToMarkers(ficha: Ficha, fileUrl?: (relPath: string) => string): MarkersResult {
  const markers: DamageMarker[] = [];
  const warnings: string[] = [];
  const usedIds = new Set<string>();

  (ficha?.danos ?? []).forEach((d, i) => {
    const ref = `dany ${d?.id ?? `#${i}`}`;
    if (!d || !isZona(d.zona)) {
      warnings.push(`${ref}: zona desconeguda (${String(d?.zona)}), no es pot situar`);
      return;
    }

    let id = d.id != null && String(d.id) !== '' ? String(d.id) : `dano-${i}`;
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${id}-${n}`)) n++;
      warnings.push(`${ref}: id repetit, reanomenat a ${id}-${n}`);
      id = `${id}-${n}`;
    }
    usedIds.add(id);

    const coord = (name: 'u' | 'v'): number => {
      const raw = d[name];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        warnings.push(`${ref}: ${name} no vàlida, es fa servir el centre de la zona`);
        return 0.5;
      }
      return Math.min(1, Math.max(0, raw));
    };
    const u = coord('u');
    const v = coord('v');

    let severity: Severidad = d.severidad;
    if (!SEVERIDADES.includes(severity)) {
      warnings.push(`${ref}: severitat desconeguda (${String(d.severidad)}), es mostra com a mitjana`);
      severity = 'media';
    }
    let status: Estado = d.estado;
    if (!ESTADOS.includes(status)) status = 'pendiente_verificar';

    const conf = d.confianza;
    const possible = !(typeof conf === 'number' && Number.isFinite(conf) && conf >= SURE_CONFIDENCE);

    const what = nonEmpty(d.tipo) ? tipoLabel(d.tipo) : nonEmpty(d.descripcion) ? d.descripcion.trim() : 'Dany';
    const label = `${what} · ${ZONE_SPECS[d.zona].label}`;

    const thumbUrl = fileUrl && nonEmpty(d.recorte) ? fileUrl(d.recorte) : null;

    markers.push({
      id, zona: d.zona, u, v, severity, status, possible,
      group: nonEmpty(d.grupo) ? d.grupo : null,
      label, thumbUrl,
      doubtful: zoneViewConflict(d) !== null,
    });
  });

  return { markers, warnings };
}
