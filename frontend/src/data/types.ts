/**
 * Tipos del panel. Copian los contratos de los backends del equipo:
 * - Neumáticos (FastAPI de Marc, `backend/app/schemas/tire.py`, rama demo):
 *   `TireAnalysis`, `SidewallResult`, `DotInfo`, `TreadDepthResult`.
 * - Daños 360° (IA de Jordi, `ia360/CONTRATO.md`, rama ia-360): `ficha.json`.
 * Los campos se llaman igual que en el JSON para poder usar las respuestas tal cual.
 */

export type TirePosition = 'front_left' | 'front_right' | 'rear_left' | 'rear_right';

/* ---------- Neumáticos (backend/app/schemas/tire.py) ---------- */

export interface DotInfo {
  raw: string;
  plant_code?: string | null;
  date_code?: string | null;
  week?: number | null;
  year?: number | null;
  age_years?: number | null;
}

export interface SidewallResult {
  raw_text?: string | null;
  size_text?: string | null;
  width_mm?: number | null;
  aspect_ratio?: number | null;
  rim_inches?: number | null;
  load_index?: number | null;
  speed_rating?: string | null;
  brand?: string | null;
  model?: string | null;
  dot?: DotInfo | null;
  confidence?: number;
  warnings?: string[];
  source?: 'ai' | 'manual';
}

export type TreadMethod =
  | 'not_measured'
  | 'manual_gauge'
  | 'interval_classifier'
  | 'calibrated_geometry'
  | 'coin_reference'
  | 'groove_reference';

export interface TreadDepthResult {
  inner_mm: number | null;
  center_mm: number | null;
  outer_mm: number | null;
  method: TreadMethod;
  /** Intervalo experimental (foto libre de la banda, modelos C + D). Nunca son mm medidos. */
  interval_estimate?: { label: string; low_mm: number; high_mm: number; confidence: number } | null;
  notes?: string[];
}

export interface TireAnalysis {
  tire_id: TirePosition | string | null;
  sidewall: SidewallResult | null;
  tread_depth: TreadDepthResult;
  requires_review: boolean;
  review_reasons: string[];
  model_versions?: Record<string, string>;
  processing_ms?: number | null;
}

/** Respuesta de POST /demo/coin (una zona medida con la moneda de 1 €). */
export interface CoinResult {
  zone: 'inner' | 'center' | 'outer';
  depth_mm: number | null;
  confidence: number;
  warnings: string[];
}

/* ---------- Daños 360° (ia360/CONTRATO.md · ficha.json) ---------- */

export type Severidad = 'alta' | 'media' | 'baja';
export type EstadoDano = 'confirmado' | 'pendiente_verificar';

export interface Dano {
  id: number;
  zona: string;
  /** Posición dentro de la pieza, 0-1 (ver CONTRATO.md). */
  u: number;
  v: number;
  tipo: string;
  descripcion: string;
  severidad: Severidad;
  confianza: number;
  estado: EstadoDano;
  t_video: [number, number];
  /** Rutas relativas al ficha.json, p. ej. "evidencias/03_capo_frame.jpg". */
  frame: string | null;
  recorte: string | null;
  bbox?: [number, number, number, number];
  grupo: string | null;
  vista?: string;
  metodo_zona?: string;
}

export interface Ficha {
  fuente: string;
  /** "referencia": informe de Rodi para un vídeo de ejemplo reconocido (no es una detección). */
  modo?: string;
  matricula: string;
  carroceria: string;
  zonas_sin_ver: string[];
  meta?: { keyframes?: number; segundos?: number };
  danos: Dano[];
  /** Daños que el mecánico ha descartado en la revisión (no salen en el informe del cliente). */
  descartados?: Dano[];
}

/* ---------- Vehículo ---------- */

export interface Vehicle {
  plate: string;
  make: string;
  model: string;
  year: number | null;
  odometer_km: number | null;
}

export interface Intervention {
  id: string;
  date: string; // ISO
  title: string;
  odometer_km: number | null;
  workshop: string;
}

/* ---------- Bolsa de trabajo del taller ---------- */

export type JobStatus = 'en_cola' | 'en_box' | 'listo';

export type ActiveWorkOrderStatus = 'scheduled' | 'in_inspection' | 'waiting_client_approval' | 'in_service';

export interface WorkshopJob {
  /** Orden de trabajo (work_orders.id): para aceptarla desde la lista de vehículos. */
  orderId?: string;
  orderNumber?: string;
  /** auth0 sub del mecánico asignado: distingue «assignats a tu» de «a altres». */
  mechanicSub?: string | null;
  /** La orden la tiene el usuario que mira (lo decide la API con su usuario de la base de datos). */
  mine?: boolean;
  mechanic: string | null;
  bay: number | null;
  status: JobStatus | ActiveWorkOrderStatus;
  /** Hora de entrada en la cola (ISO). */
  queued_at: string;
}

export interface VehicleRecord {
  vehicle: Vehicle;
  /** Vehicle registrat a Tiger Data (vehicles.id): per a les opinions i els danys del client. */
  vehicleId?: string | null;
  history: Intervention[];
  /** Sesión del backend FastAPI (/demo/session). null = aún no se ha enviado nada. */
  session: string | null;
  /** Una entrada por rueda, tal como la devuelve /demo/sidewall + /demo/coin. */
  tires: Record<TirePosition, TireAnalysis>;
  ficha: Ficha | null;
  /**
   * Vídeo de ejemplo reconocido (modo referencia): `ficha` es el informe de Rodi y esta,
   * la detección de la IA de daños sobre el mismo vídeo. null = solo hay una ficha.
   */
  fichaIa?: Ficha | null;
  /** URL base para resolver `frame`/`recorte` de la ficha. */
  evidenceBase: string | null;
  /** Vídeo 360° analizado (`video360_…`): el visor 3D lo reconstruye. */
  videoId?: string | null;
  /** OK del mecánico: solo entonces existe el informe del cliente. */
  approval?: { at: string; by: string | null } | null;
  /** Asignación en el taller; null = el vehículo no está en la bolsa de trabajo. */
  job: WorkshopJob | null;
  /** true si los datos no vienen del backend (demo). */
  sample: boolean;
}
