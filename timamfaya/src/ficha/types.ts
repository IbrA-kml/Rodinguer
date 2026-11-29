/**
 * `ficha.json` produced by the 360° damage AI (branch `ia-360`, `ia360/CONTRATO.md`)
 * and served by `GET /demo/video/{session}/{video_id}` under the `ficha` key.
 * Field names stay in Spanish exactly as the AI writes them.
 */

export const ZONAS = [
  'capo', 'techo', 'porton', 'luna_delantera', 'luna_trasera',
  'paragolpes_delantero_izq', 'paragolpes_delantero_centro', 'paragolpes_delantero_dch',
  'paragolpes_trasero_izq', 'paragolpes_trasero_centro', 'paragolpes_trasero_dch',
  'aleta_delantera_izq', 'aleta_delantera_dch',
  'aleta_trasera_izq', 'aleta_trasera_dch',
  'puerta_delantera_izq', 'puerta_delantera_dch',
  'puerta_trasera_izq', 'puerta_trasera_dch',
  'estribo_izq', 'estribo_dch',
  'retrovisor_izq', 'retrovisor_dch',
  'faro_izq', 'faro_dch',
  'piloto_izq', 'piloto_dch',
  'llanta_delantera_izq', 'llanta_delantera_dch',
  'llanta_trasera_izq', 'llanta_trasera_dch',
] as const;
export type Zona = (typeof ZONAS)[number];

/** 8 views around the car, clockwise seen from above (`ia360/rodi_damage/zonas.py`). */
export const VISTAS = [
  'frontal', 'frontal_izq', 'lateral_izq', 'trasera_izq',
  'trasera', 'trasera_dch', 'lateral_dch', 'frontal_dch',
] as const;
export type Vista = (typeof VISTAS)[number];

export type Severidad = 'alta' | 'media' | 'baja';
export type Estado = 'confirmado' | 'pendiente_verificar';

export interface Dano {
  id: number | string;
  zona: Zona;
  /** 0–1 inside the zone. See `ZoneSpec.axis` for the meaning of u and v. */
  u: number;
  v: number;
  tipo: string;
  descripcion: string;
  severidad: Severidad;
  confianza: number;
  estado: Estado;
  /** Same value = same accident. null = isolated. */
  grupo: string | null;
  /** [start, end] seconds in the source video. */
  t_video?: [number, number] | null;
  /** Paths relative to ficha.json, e.g. "evidencias/01_x_frame.jpg". */
  frame?: string | null;
  recorte?: string | null;
  // Debug fields the viewer ignores: bbox, vista, metodo_zona.
  [extra: string]: unknown;
}

export interface Ficha {
  fuente?: string;
  /** Never displayed or logged by the viewer (privacy). */
  matricula?: string;
  carroceria?: string;
  danos: Dano[];
  /** Panel-gap false positives moved aside by the backend (`filter_panel_gaps`). */
  filtrados?: Dano[];
  /** Views (not zones!) the video did not cover. */
  zonas_sin_ver?: Vista[];
  meta?: { keyframes?: number; segundos?: number };
  /** Set on synthetic fixtures: the UI must show a visible badge. */
  is_simulated?: boolean;
}

/** Response of GET /demo/video/{session}/{video_id}. */
export interface DemoVideoResponse {
  id: string;
  file?: string;
  width?: number;
  height?: number;
  fps?: number;
  duration_s?: number | null;
  damage?: { status: 'queued' | 'running' | 'done' | 'error' | 'unavailable'; error?: string; seconds?: number };
  /** Template id picked on upload (`public/models/templates/index.json`). */
  car_model?: string | null;
  ficha: Ficha | null;
  /**
   * Known example video (reference mode): `ficha` holds Rodi's inspection report and this one the
   * damage AI's own result for the same video, so both can be compared.
   */
  ficha_ia?: Ficha | null;
}

/** Below this the model itself is unsure: shown as "possible" (same rule as /demo). */
export const SURE_CONFIDENCE = 0.5;
