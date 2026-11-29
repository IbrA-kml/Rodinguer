/**
 * Dos orígenes de daños para el mismo vídeo 360° (modo referencia de la IA de Rodi):
 *  - «Informe Rodi»: el informe de inspección de Rodi para el vídeo de ejemplo (`ficha`);
 *  - «IA 360°»: lo que detecta la IA de daños en ese mismo vídeo (`ficha_ia`).
 * Van por separado (cada uno con su lista y su etiqueta) pero se ven juntos. En el visor 3D
 * los ids de la IA llevan +1000 (timamfaya/src/ficha/sources.ts), así caben en una lista.
 */
import type { Dano, Ficha } from '@/data/types';

export type DamageSource = 'rodi' | 'ia';

export const IA_ID_OFFSET = 1000;

export const SOURCE_META: Record<DamageSource, { label: string; short: string; hint: string }> = {
  rodi: { label: 'Informe Rodi', short: 'Rodi', hint: 'Danys de l’informe d’inspecció de Rodi per a aquest vídeo.' },
  ia: { label: 'IA 360°', short: 'IA', hint: 'Deteccions de la IA de danys sobre el mateix vídeo.' },
};

/** Id de un daño en el visor 3D. */
export const viewerId = (source: DamageSource, id: number) => (source === 'ia' ? IA_ID_OFFSET + id : id);

/** Daño que el visor 3D ha tocado → origen + id de su ficha. */
export function fromViewerId(id: number): { source: DamageSource; id: number } {
  return id >= IA_ID_OFFSET ? { source: 'ia', id: id - IA_ID_OFFSET } : { source: 'rodi', id };
}

/** La ficha principal es un informe de Rodi (vídeo de ejemplo reconocido), no una detección. */
export const isReference = (f: Ficha | null | undefined) => (f as { modo?: string } | null)?.modo === 'referencia';

export interface SourcedDano extends Dano {
  source: DamageSource;
}

/** Origen de la ficha principal: informe de Rodi (modo referencia) o detección de la IA. */
export const mainSource = (f: Ficha | null | undefined): DamageSource => (isReference(f) ? 'rodi' : 'ia');

/** Las dos listas juntas, cada daño con su origen (para contar o pintar en 2D). */
export function allDamages(ficha: Ficha | null, fichaIa: Ficha | null | undefined): SourcedDano[] {
  const main = mainSource(ficha);
  return [
    ...(ficha?.danos ?? []).map((d) => ({ ...d, source: main })),
    ...(main === 'rodi' ? fichaIa?.danos ?? [] : []).map((d) => ({ ...d, source: 'ia' as const })),
  ];
}

/**
 * Mismo criterio que la demo (backend/app/demo/index.html, `SURE`): por debajo del 50 % el propio
 * modelo duda, así que es un «posible» que se enseña plegado para revisarlo a ojo; quitaba
 * muchísimos falsos positivos. Los daños del informe de Rodi siempre cuentan.
 */
export const SURE_CONFIDENCE = 0.5;

export const isSure = (d: Pick<Dano, 'confianza' | 'metodo_zona'>) =>
  d.metodo_zona === 'referencia' || d.confianza >= SURE_CONFIDENCE;

/** Confianza de la IA en texto: «55 %». */
export const pct = (c: number) => `${Math.round(c * 100)} %`;

/** Tipus de dany de la IA en català (mateixa llista que el visor 3D, timamfaya/src/ficha/labels.ts). */
const TIPO_LABEL: Record<string, string> = {
  rayada: 'Ratllada',
  abolladura: 'Bony',
  grieta: 'Fissura',
  picotazo: 'Cop de pedra',
  pintura_deteriorada: 'Pintura deteriorada',
  pieza_faltante: 'Peça que falta',
  optica_deteriorada: 'Òptica deteriorada',
  cristal_roto: 'Vidre trencat',
  llanta_rascada: 'Llanta rascada',
};

/** Títol d'un dany: el tipus en català; si no és conegut, la descripció tal qual. */
export const damageTitle = (d: Pick<Dano, 'tipo' | 'descripcion'>) => TIPO_LABEL[(d.tipo ?? '').toLowerCase()] ?? d.descripcion;
