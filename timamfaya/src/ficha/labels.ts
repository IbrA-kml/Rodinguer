/** Catalan labels of the AI damage types (`TIPOS` in ia360/rodi_damage/zonas.py). */
export const TIPO_LABEL: Record<string, string> = {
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

/** Catalan label of an AI damage type; unknown types are humanised ("foo_bar" → "Foo bar"). */
export function tipoLabel(tipo: string): string {
  const key = (tipo ?? '').trim().toLowerCase();
  if (TIPO_LABEL[key]) return TIPO_LABEL[key];
  const human = key.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return human ? human.charAt(0).toUpperCase() + human.slice(1) : 'Dany';
}

export const SEVERIDAD_LABEL = { alta: 'Alta', media: 'Mitjana', baja: 'Baixa' } as const;
export const ESTADO_LABEL = { confirmado: 'Confirmat', pendiente_verificar: 'Pendent de verificar' } as const;

/** Catalan names of the 8 views of the 360° video (left/right from the driver's seat). */
export const VISTA_LABEL: Record<string, string> = {
  frontal: 'davant', frontal_izq: 'davant-esquerra', lateral_izq: 'lateral esquerre', trasera_izq: 'darrere-esquerra',
  trasera: 'darrere', trasera_dch: 'darrere-dreta', lateral_dch: 'lateral dret', frontal_dch: 'davant-dreta',
};
