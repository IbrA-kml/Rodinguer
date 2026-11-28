/**
 * Modelo de dominio del frontend de RODI VISION.
 *
 * Estos tipos son el contrato entre la interfaz y los futuros servicios
 * (API `server/`, módulo de IA `backend/`, visor 3D). La UI solo depende de
 * ellos, nunca de cómo se obtienen los datos.
 */

export type InspectionType = 'recepcion' | 'pre_entrega' | 'mantenimiento' | 'peritaje';

export type InspectionStatus = 'borrador' | 'en_curso' | 'pendiente_validacion' | 'completada';

export type Severity = 'leve' | 'moderada' | 'grave';

export type DamageType = 'aranazo' | 'abolladura' | 'grieta' | 'rotura' | 'desgaste' | 'corrosion';

/** Estado de la revisión humana de un daño. */
export type DamageReviewStatus = 'pendiente' | 'confirmada' | 'descartada';

/** Origen del daño: detectado por el modelo de IA o añadido por un técnico. */
export type DamageSource = 'ia' | 'manual';

export type TirePosition = 'del_izq' | 'del_der' | 'tras_izq' | 'tras_der';

export type TireStatus = 'correcto' | 'atencion' | 'sustituir';

export type VehiclePart =
  | 'parachoques_delantero'
  | 'capo'
  | 'faro_izquierdo'
  | 'faro_derecho'
  | 'parabrisas'
  | 'techo'
  | 'aleta_delantera_izquierda'
  | 'aleta_delantera_derecha'
  | 'puerta_delantera_izquierda'
  | 'puerta_delantera_derecha'
  | 'puerta_trasera_izquierda'
  | 'puerta_trasera_derecha'
  | 'retrovisor_izquierdo'
  | 'retrovisor_derecho'
  | 'aleta_trasera_izquierda'
  | 'aleta_trasera_derecha'
  | 'maletero'
  | 'parachoques_trasero';

export interface Client {
  name: string;
  phone?: string;
  email?: string;
}

export interface Vehicle {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year?: number;
  mileage: number;
  color?: string;
  client: Client;
}

/** Caja delimitadora normalizada (0–1) sobre la fotografía. */
export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Damage {
  id: string;
  part: VehiclePart;
  type: DamageType;
  severity: Severity;
  source: DamageSource;
  /** Confianza del modelo (0–1). Solo existe si source === 'ia'. */
  confidence?: number;
  status: DamageReviewStatus;
  photoId?: string;
  bbox?: BoundingBox;
  notes?: string;
  detectedAt: string;
}

export type TireDataOrigin = 'api' | 'manual' | 'simulated' | 'demo';

export type TreadZoneKey = 'inner' | 'center' | 'outer';

export interface TreadCoinZoneMeasurement {
  zone: TreadZoneKey;
  depthMm: number | null;
  confidence: number | null;
  /** [cx, cy, r] en píxels de la imatge original. */
  coin: [number, number, number] | null;
  /** Posició Y de la línia de la goma en píxels de la imatge original. */
  treadLineY: number | null;
  lineSource: 'auto' | 'manual' | null;
  mmPerPx: number | null;
  warnings: string[];
  photoUrl?: string;
  source: TireDataOrigin;
}

export interface TireDepth {
  /** Profunditat del dibuix en mm. `null` significa "No mesurat" (mai `0`). */
  inner: number | null;
  center: number | null;
  outer: number | null;
  /** Mètode retornat per la API (`manual_gauge`, `coin_reference`, `not_measured`, etc.). */
  method?: string | null;
  /** Estimació d'interval si la API l'aporta. */
  intervalEstimate?: string | null;
  /** Notes del resultat de profunditat. */
  notes?: string | null;
  /** Origen dels valors de profunditat. */
  source?: TireDataOrigin;
  /** Mesures per zona fetes amb moneda d'1 € (Nivell 3). */
  coinZones?: Partial<Record<TreadZoneKey, TreadCoinZoneMeasurement>>;
}

export interface TireAnalysisMeta {
  /** Origen de los datos del flanco. */
  origin: TireDataOrigin;
  tireId?: string | null;
  rawText?: string | null;
  widthMm?: number | null;
  aspectRatio?: number | null;
  construction?: string | null;
  rimInches?: number | null;
  loadIndexDual?: number | null;
  loadKg?: number | null;
  speedKmh?: number | null;
  dotWeek?: number | null;
  dotYear?: number | null;
  flags?: string[];
  confidence?: number | null;
  warnings?: string[];
  requiresReview?: boolean;
  reviewReasons?: string[];
  modelVersions?: Record<string, string | null>;
  processingMs?: number | null;
  sidewallSource?: string | null;
  endpointUsed?: string | null;
  /** Motivo por el que se activó el modo simulado, si aplica. */
  fallbackReason?: string | null;
}

export interface Tire {
  position: TirePosition;
  brand: string | null;
  model?: string | null;
  size: string | null;
  loadIndex: number | null;
  speedCode: string | null;
  dot?: string | null;
  depth: TireDepth;
  photoId?: string;
  /** URL temporal de vista previa de la foto del flanco subida en esta sesión. */
  photoUrl?: string;
  /** Metadatos del análisis del flanco o del modo simulado. */
  analysis?: TireAnalysisMeta;
}

export type PhotoAngle =
  | 'frontal'
  | 'trasera'
  | 'lateral_izquierdo'
  | 'lateral_derecho'
  | 'tres_cuartos_delantero'
  | 'tres_cuartos_trasero'
  | 'detalle'
  | 'neumatico';

export interface InspectionMedia {
  id: string;
  kind: 'foto' | 'video';
  angle: PhotoAngle;
  label: string;
  /** URL real de la imagen. En los datos de demostración no hay fotografías. */
  url?: string;
  capturedAt?: string;
}

export interface Inspection {
  id: string;
  code: string;
  vehicle: Vehicle;
  type: InspectionType;
  status: InspectionStatus;
  /** Paso actual del proceso guiado (0–5). */
  step: number;
  technician: string;
  createdAt: string;
  updatedAt: string;
  media: InspectionMedia[];
  tires: Tire[];
  damages: Damage[];
  notes?: string;
  validatedBy?: string;
}

export type ActivityKind =
  | 'inspeccion_creada'
  | 'inspeccion_completada'
  | 'danio_confirmado'
  | 'danio_descartado'
  | 'neumatico_alerta'
  | 'informe_generado';

export interface Activity {
  id: string;
  kind: ActivityKind;
  message: string;
  at: string;
  inspectionId?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  at: string;
  read: boolean;
  inspectionId?: string;
}

export interface NewInspectionInput {
  plate: string;
  brand: string;
  model: string;
  year?: number;
  mileage: number;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  type: InspectionType;
  notes?: string;
}

export type InspectionPatch = Partial<
  Pick<Inspection, 'status' | 'step' | 'tires' | 'damages' | 'media' | 'notes' | 'validatedBy'>
>;
