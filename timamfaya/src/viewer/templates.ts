import { useEffect, useState } from 'react';
import { VEHICLE_MODEL } from './modelConfig';

/**
 * Library of clean car templates (`public/models/templates/index.json`). Every GLB is already
 * normalised offline: +Z front, +X driver's left, +Y up, metres, ~4.5 m long, centred on
 * x = z = 0, ground at y = 0, base colours as vertex colours (COLOR_0) or materials.
 *
 * Kept free of three.js imports: the upload page uses it too.
 */
export type TemplateKind = 'berlina' | 'compacte' | 'familiar' | 'suv' | 'monovolum' | 'furgoneta' | 'pickup' | 'esportiu' | 'altres';

export interface CarTemplate {
  id: string;
  label: string;
  kind: TemplateKind;
  /** Resolved URL of the GLB (BASE_URL already applied). */
  url: string;
  attribution: { text: string; url: string };
  /** The GLB is the part-segmented sedan: damage zones work on it directly (no pin projection). */
  partsZones?: boolean;
}

export const DEFAULT_TEMPLATE_ID = 'berlina-grab3d';

const base = import.meta.env.BASE_URL;
const resolveUrl = (u: string) => (/^(https?:)?\/\//.test(u) || u.startsWith('/') ? u : `${base}${u}`);

/** The existing sedan, always available even when the index cannot be fetched. */
export const SEED_TEMPLATE: CarTemplate = {
  id: DEFAULT_TEMPLATE_ID,
  label: 'Berlina',
  kind: 'berlina',
  url: VEHICLE_MODEL.url,
  partsZones: true,
  attribution: VEHICLE_MODEL.attribution,
};

export const KIND_LABEL: Record<TemplateKind, string> = {
  berlina: 'Berlina',
  compacte: 'Compacte',
  familiar: 'Familiar',
  suv: 'SUV',
  monovolum: 'Monovolum',
  furgoneta: 'Furgoneta',
  pickup: 'Pick-up',
  esportiu: 'Esportiu',
  altres: 'Altres',
};

const ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;
export const isTemplateId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);

function parseEntry(raw: unknown): CarTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!isTemplateId(o.id) || typeof o.url !== 'string' || !o.url) return null;
  const kind = (typeof o.kind === 'string' && o.kind in KIND_LABEL ? o.kind : 'altres') as TemplateKind;
  const att = (o.attribution ?? {}) as Record<string, unknown>;
  return {
    id: o.id,
    label: typeof o.label === 'string' && o.label ? o.label : KIND_LABEL[kind],
    kind,
    url: resolveUrl(o.url),
    attribution: { text: typeof att.text === 'string' ? att.text : '', url: typeof att.url === 'string' ? att.url : '' },
    partsZones: o.partsZones === true,
  };
}

let indexPromise: Promise<CarTemplate[]> | null = null;

/** Fetches the index once per page load; the seed sedan is always first. */
export function loadTemplateIndex(): Promise<CarTemplate[]> {
  indexPromise ??= fetch(`${base}models/templates/index.json`)
    .then((r) => (r.ok ? (r.json() as Promise<unknown>) : []))
    .then((j) => {
      const list = (Array.isArray(j) ? j : []).map(parseEntry).filter((t): t is CarTemplate => !!t);
      const seen = new Set<string>();
      const out: CarTemplate[] = [];
      for (const t of [list.find((t) => t.id === DEFAULT_TEMPLATE_ID) ?? SEED_TEMPLATE, ...list]) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
      }
      return out;
    })
    .catch(() => [SEED_TEMPLATE]);
  return indexPromise;
}

/** Template list (starts with just the seed sedan, then the fetched index). */
export function useTemplateIndex(): CarTemplate[] {
  const [list, setList] = useState<CarTemplate[]>([SEED_TEMPLATE]);
  useEffect(() => {
    let alive = true;
    void loadTemplateIndex().then((l) => { if (alive) setList(l); });
    return () => { alive = false; };
  }, []);
  return list;
}

/** The template for `id`, else the default sedan. */
export const findTemplate = (list: CarTemplate[], id: string | null | undefined): CarTemplate =>
  list.find((t) => t.id === id) ?? list.find((t) => t.id === DEFAULT_TEMPLATE_ID) ?? SEED_TEMPLATE;
