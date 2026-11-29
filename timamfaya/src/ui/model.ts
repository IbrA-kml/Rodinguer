import { SURE_CONFIDENCE, ZONAS, type Dano, type Ficha, type Severidad, type Vista, type Zona } from '@/ficha/types';
import { ZONE_SPECS } from '@/ficha/zones';
import { zoneViewConflict } from '@/ficha/coherence';

/** One damage of the ficha as the UI shows it. `id` matches `DamageMarker.id`. */
export interface DamageItem {
  id: string;
  d: Dano;
  possible: boolean;
  /** Evidence crop / full frame URLs (null with the sample or when the AI gave none). */
  crop: string | null;
  frame: string | null;
  /** View the AI saw it from, when that view cannot see the zone (placement doubtful). */
  doubtfulView: Vista | null;
}

export type Filter = 'all' | 'confirmed' | 'pending' | 'possible';

export const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tots' },
  { id: 'confirmed', label: 'Confirmats' },
  { id: 'pending', label: 'Pendents' },
  { id: 'possible', label: 'Possibles' },
];

export const markerIdOf = (d: Dano): string => String(d.id);

export function toItems(ficha: Ficha, fileUrl: ((rel: string) => string) | null): DamageItem[] {
  const url = (rel: string | null | undefined) => (rel && fileUrl ? fileUrl(rel) : null);
  return ficha.danos.map(d => ({
    id: markerIdOf(d),
    d,
    possible: !(d.confianza >= SURE_CONFIDENCE),
    crop: url(d.recorte),
    frame: url(d.frame),
    doubtfulView: zoneViewConflict(d),
  }));
}

export function matchesFilter(it: DamageItem, f: Filter): boolean {
  switch (f) {
    case 'all': return true;
    case 'possible': return it.possible;
    case 'confirmed': return !it.possible && it.d.estado === 'confirmado';
    case 'pending': return !it.possible && it.d.estado !== 'confirmado';
  }
}

const zoneIndex = (z: Zona) => { const i = ZONAS.indexOf(z); return i < 0 ? 999 : i; };
const SEV_RANK: Record<Severidad, number> = { alta: 0, media: 1, baja: 2 };

/** Stable spatial order: by zone (front to back as in ZONAS), then severity, then confidence. */
export function sortItems(items: DamageItem[]): DamageItem[] {
  return [...items].sort((a, b) =>
    zoneIndex(a.d.zona) - zoneIndex(b.d.zona)
    || (SEV_RANK[a.d.severidad] ?? 3) - (SEV_RANK[b.d.severidad] ?? 3)
    || b.d.confianza - a.d.confianza);
}

export function groupByZone(items: DamageItem[]): { zona: Zona; label: string; items: DamageItem[] }[] {
  const out: { zona: Zona; label: string; items: DamageItem[] }[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (last && last.zona === it.d.zona) last.items.push(it);
    else out.push({ zona: it.d.zona, label: zoneLabel(it.d.zona), items: [it] });
  }
  return out;
}

export function zoneLabel(z: string): string {
  return ZONE_SPECS[z as Zona]?.label ?? z.replace(/_/g, ' ');
}

export const VISTA_LABEL: Record<Vista, string> = {
  frontal: 'frontal',
  frontal_izq: 'frontal esquerra',
  lateral_izq: 'lateral esquerre',
  trasera_izq: 'posterior esquerra',
  trasera: 'posterior',
  trasera_dch: 'posterior dreta',
  lateral_dch: 'lateral dret',
  frontal_dch: 'frontal dreta',
};

export const pct = (c: number) => `${Math.round((Number.isFinite(c) ? c : 0) * 100)} %`;

/** "1 dany" / "3 danys" style plurals. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function fmtSeconds(t: number): string {
  return (Math.round(t * 10) / 10).toLocaleString('ca-ES');
}
