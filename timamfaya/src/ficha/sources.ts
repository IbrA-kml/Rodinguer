import type { Dano, Ficha } from './types';

/**
 * Two damage sources for one video (reference mode of the damage API):
 *  - `rodi`: Rodi's inspection report for the known example video (`ficha`);
 *  - `ia`:   the 360° damage AI's own detections (`ficha_ia`).
 * They are kept apart (own ids, own label) but can be shown together.
 * AI ids are shifted by IA_ID_OFFSET so both fit in one list; the Rodi web uses the same rule.
 */
export type DamageSource = 'tot' | 'rodi' | 'ia';

export const IA_ID_OFFSET = 1000;

const tag = (d: Dano, label: string): Dano => ({ ...d, descripcion: `${label} · ${d.descripcion}` });

const shiftIa = (d: Dano): Dano => ({
  ...d,
  id: IA_ID_OFFSET + Number(d.id),
  grupo: d.grupo ? `ia-${d.grupo}` : d.grupo,
});

/** The ficha shown for a source. Without an AI result there is only the main ficha. */
export function fichaForSource(rodi: Ficha, ia: Ficha | null | undefined, source: DamageSource): Ficha {
  if (!ia) return rodi;
  const iaDanos = ia.danos.map(shiftIa);
  if (source === 'rodi') return rodi;
  if (source === 'ia') return { ...ia, danos: iaDanos };
  return {
    ...rodi,
    danos: [...rodi.danos.map(d => tag(d, 'Informe Rodi')), ...iaDanos.map(d => tag(d, 'IA'))],
    filtrados: ia.filtrados ?? rodi.filtrados,
  };
}

export const SOURCE_LABEL: Record<DamageSource, string> = { tot: 'Tot', rodi: 'Informe Rodi', ia: 'IA 360°' };
