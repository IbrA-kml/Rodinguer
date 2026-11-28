import type { Dano, Ficha } from './types';

/**
 * SYNTHETIC ficha (no real car, no plate, no photos) covering every visual case of the viewer:
 *  - group "siniestro_A" of 3 on the rear right corner (bumper third + quarter + tail light),
 *  - each split-bumper third once (front izq, rear centro, rear dch),
 *  - a sill (bottom strip of the doors), the rear window (cropped glass), a mirror and a wheel,
 *  - all severities, some `pendiente_verificar`, two "possible" ones (confianza < 0.5).
 * Evidence paths are null: there are no synthetic photos, the UI must cope without thumbnails.
 * `zonas_sin_ver: ['frontal']` makes exactly one zone unseen: `paragolpes_delantero_centro`
 * (the only zone visible from the frontal view alone).
 */
const d = (x: Dano): Dano => ({ frame: null, recorte: null, ...x });

/** Panel-gap false positive the backend moved aside (never drawn as a marker). */
export const SAMPLE_FILTRADOS: Dano[] = [
  d({ id: 90, zona: 'capo', u: 0.5, v: 0.92, tipo: 'rayada', descripcion: 'Línia recta a la junta del capó', severidad: 'baja', confianza: 0.31, estado: 'pendiente_verificar', grupo: null, t_video: [2.0, 2.6] }),
];

export const SAMPLE_FICHA: Ficha = {
  fuente: 'simulat',
  is_simulated: true,
  carroceria: 'familiar',
  danos: [
    d({ id: 1, zona: 'paragolpes_trasero_dch', u: 0.7, v: 0.45, tipo: 'abolladura', descripcion: 'Bony a la cantonada del para-xocs', severidad: 'alta', confianza: 0.91, estado: 'confirmado', grupo: 'siniestro_A', t_video: [21.4, 23.0] }),
    d({ id: 2, zona: 'aleta_trasera_dch', u: 0.85, v: 0.4, tipo: 'rayada', descripcion: 'Ratllada llarga a l\'aleta', severidad: 'media', confianza: 0.83, estado: 'confirmado', grupo: 'siniestro_A', t_video: [19.8, 21.2] }),
    d({ id: 3, zona: 'piloto_dch', u: 0.5, v: 0.5, tipo: 'optica_deteriorada', descripcion: 'Pilot esquerdat', severidad: 'media', confianza: 0.64, estado: 'pendiente_verificar', grupo: 'siniestro_A', t_video: [22.1, 23.0] }),
    d({ id: 4, zona: 'paragolpes_delantero_izq', u: 0.3, v: 0.3, tipo: 'rayada', descripcion: 'Rascada baixa al para-xocs', severidad: 'baja', confianza: 0.72, estado: 'confirmado', grupo: null, t_video: [3.2, 4.0] }),
    d({ id: 5, zona: 'paragolpes_trasero_centro', u: 0.55, v: 0.6, tipo: 'picotazo', descripcion: 'Possible cop de pedra', severidad: 'baja', confianza: 0.38, estado: 'pendiente_verificar', grupo: null, t_video: [17.5, 18.1] }),
    d({ id: 6, zona: 'estribo_izq', u: 0.4, v: 0.5, tipo: 'pintura_deteriorada', descripcion: 'Pintura aixecada a l\'estrep', severidad: 'media', confianza: 0.42, estado: 'pendiente_verificar', grupo: null, t_video: [9.0, 10.4] }),
    d({ id: 7, zona: 'luna_trasera', u: 0.35, v: 0.7, tipo: 'grieta', descripcion: 'Esquerda a la lluna posterior', severidad: 'alta', confianza: 0.88, estado: 'confirmado', grupo: null, t_video: [15.2, 16.0] }),
    d({ id: 8, zona: 'retrovisor_dch', u: 0.3, v: 0.6, tipo: 'rayada', descripcion: 'Carcassa del retrovisor ratllada', severidad: 'baja', confianza: 0.69, estado: 'confirmado', grupo: null, t_video: [28.3, 29.0] }),
    d({ id: 9, zona: 'llanta_delantera_izq', u: 0.5, v: 0.2, tipo: 'llanta_rascada', descripcion: 'Llanta rascada per la vorera', severidad: 'media', confianza: 0.77, estado: 'confirmado', grupo: null, t_video: [6.1, 7.3] }),
  ],
  filtrados: SAMPLE_FILTRADOS,
  zonas_sin_ver: ['frontal'],
  meta: { keyframes: 24, segundos: 32 },
};
