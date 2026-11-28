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

export type DamageType =
  | 'aranazo'
  | 'abolladura'
  | 'grieta'
  | 'pintura'
  | 'rotura'
  | 'desgaste'
  | 'corrosion'
  | 'otro';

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
  | 'parachoques_trasero'
  | 'piloto_izquierdo'
  | 'piloto_derecho'
  | 'llanta_delantera_izquierda'
  | 'llanta_delantera_derecha'
  | 'llanta_trasera_izquierda'
  | 'llanta_trasera_derecha';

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
  /** Fotografía de origen enviada por la API (`image_url`), si no está entre los medios de la inspección. */
  photoUrl?: string;
  bbox?: BoundingBox;
  /**
   * Punto del daño sobre el vehículo en coordenadas normalizadas (0–1), independientes
   * del modelo 3D: x 0 = lado derecho → 1 = lado izquierdo; y 0 = suelo → 1 = techo;
   * z 0 = trasera → 1 = frontal. El visor lo apoya sobre la superficie de la pieza.
   */
  position?: VehiclePoint;
  notes?: string;
  detectedAt: string;
}

/** Coordenadas normalizadas (0–1) sobre la caja del vehículo. */
export interface VehiclePoint {
  x: number;
  y: number;
  z: number;
}

export interface TireDepth {
  /** Profundidad del dibujo en mm. */
  inner: number;
  center: number;
  outer: number;
}

export interface Tire {
  position: TirePosition;
  brand: string;
  size: string;
  loadIndex: number;
  speedCode: string;
  dot?: string;
  depth: TireDepth;
  photoId?: string;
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
